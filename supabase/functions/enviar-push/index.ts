// Longe & Perto — Edge Function de envio de Push Notifications via Firebase Cloud Messaging (HTTP v1).
// Secret esperado no Supabase: FCM_SERVICE_ACCOUNT (JSON inteiro da Conta de Servico do Firebase).
// Se o secret ainda nao estiver configurado, retorna resposta controlada sem quebrar o app.

import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};

const TIPOS_VALIDOS = new Set(["carinho", "dengo", "recado", "envelope", "jogo"]);

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" }
  });
}

function base64Url(bytes: Uint8Array): string {
  let str = "";
  for (let i = 0; i < bytes.length; i++) str += String.fromCharCode(bytes[i]);
  return btoa(str).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlText(txt: string): string {
  return base64Url(new TextEncoder().encode(txt));
}

function pemParaDer(pem: string): ArrayBuffer {
  const limpo = pem
    .replace(/-----BEGIN PRIVATE KEY-----/g, "")
    .replace(/-----END PRIVATE KEY-----/g, "")
    .replace(/\s+/g, "");
  const bin = atob(limpo);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}

async function obterTokenOAuth(sa: { client_email: string; private_key: string; token_uri?: string }): Promise<string> {
  const agora = Math.floor(Date.now() / 1000);
  const header = base64UrlText(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = base64UrlText(JSON.stringify({
    iss: sa.client_email,
    scope: "https://www.googleapis.com/auth/firebase.messaging",
    aud: sa.token_uri || "https://oauth2.googleapis.com/token",
    iat: agora,
    exp: agora + 3600
  }));
  const entrada = `${header}.${claim}`;
  const chave = await crypto.subtle.importKey(
    "pkcs8",
    pemParaDer(sa.private_key),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const assinatura = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    chave,
    new TextEncoder().encode(entrada)
  );
  const jwt = `${entrada}.${base64Url(new Uint8Array(assinatura))}`;

  const resp = await fetch(sa.token_uri || "https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: jwt
    })
  });
  const data = await resp.json();
  if (!resp.ok || !data.access_token) {
    throw new Error(data.error_description || data.error || "Falha ao autenticar no Google OAuth");
  }
  return data.access_token as string;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ ok: false, motivo: "metodo_invalido" }, 405);

  let body: { sala?: string; de?: number; tipo?: string; titulo?: string; corpo?: string };
  try {
    body = await req.json();
  } catch {
    return json({ ok: false, motivo: "json_invalido" }, 400);
  }

  const sala = String(body.sala || "").trim();
  const de = Number(body.de);
  const tipo = String(body.tipo || "").trim();
  const titulo = String(body.titulo || "Longe & Perto").trim().slice(0, 80);
  const corpo = String(body.corpo || "Voce recebeu um novo carinho.").trim().slice(0, 180);

  if (!sala || sala.length > 64 || (de !== 0 && de !== 1) || !TIPOS_VALIDOS.has(tipo)) {
    return json({ ok: false, motivo: "parametros_invalidos" }, 400);
  }

  const fcmRaw = Deno.env.get("FCM_SERVICE_ACCOUNT");
  if (!fcmRaw) {
    return json({ ok: false, motivo: "fcm_nao_configurado" }, 200);
  }

  let sa: { project_id: string; client_email: string; private_key: string; token_uri?: string };
  try {
    sa = JSON.parse(fcmRaw);
    if (!sa.project_id || !sa.client_email || !sa.private_key) throw new Error("Campos ausentes");
  } catch {
    return json({ ok: false, motivo: "fcm_secret_invalido" }, 200);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceKey) {
    return json({ ok: false, motivo: "supabase_env_ausente" }, 500);
  }

  const sb = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
  const { data: salaRow } = await sb.from("salas").select("codigo").eq("codigo", sala).maybeSingle();
  if (!salaRow) {
    return json({ ok: false, motivo: "sala_nao_encontrada" }, 404);
  }

  const para = 1 - de;
  const { data: dispositivos, error } = await sb
    .from("dispositivos")
    .select("id, token")
    .eq("sala", sala)
    .eq("jogador", para);

  if (error) return json({ ok: false, motivo: "erro_consulta" }, 500);
  if (!dispositivos || !dispositivos.length) {
    return json({ ok: true, enviados: 0, motivo: "sem_dispositivos" }, 200);
  }

  let accessToken: string;
  try {
    accessToken = await obterTokenOAuth(sa);
  } catch (err) {
    return json({ ok: false, motivo: "erro_oauth", detalhe: String(err) }, 200);
  }

  const endpoint = `https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`;
  let enviados = 0;
  const invalidos: string[] = [];

  for (const d of dispositivos) {
    try {
      const resp = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${accessToken}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          message: {
            token: d.token,
            notification: { title: titulo, body: corpo },
            data: { sala, tipo },
            android: {
              priority: "high",
              notification: {
                channel_id: "longe_perto_geral",
                icon: "ic_stat_longe_perto",
                color: "#D9826D"
              }
            }
          }
        })
      });
      if (resp.ok) {
        enviados++;
      } else {
        const txt = await resp.text();
        if (resp.status === 404 || txt.includes("UNREGISTERED")) {
          invalidos.push(d.token);
        }
      }
    } catch {
      // ignora falha individual para nao travar os demais tokens
    }
  }

  if (invalidos.length) {
    await sb.from("dispositivos").delete().in("token", invalidos);
  }

  return json({ ok: true, enviados, removidos: invalidos.length }, 200);
});

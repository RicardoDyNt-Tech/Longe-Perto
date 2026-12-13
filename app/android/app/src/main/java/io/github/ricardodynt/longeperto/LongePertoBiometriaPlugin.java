package io.github.ricardodynt.longeperto;

import androidx.annotation.NonNull;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import androidx.fragment.app.FragmentActivity;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.concurrent.Executor;

@CapacitorPlugin(name = "LongePertoBiometria")
public class LongePertoBiometriaPlugin extends Plugin {
    private static final int AUTH_TYPES =
        BiometricManager.Authenticators.BIOMETRIC_WEAK
            | BiometricManager.Authenticators.DEVICE_CREDENTIAL;

    @PluginMethod
    public void disponivel(PluginCall call) {
        BiometricManager bm = BiometricManager.from(getContext());
        int status = bm.canAuthenticate(AUTH_TYPES);
        JSObject ret = new JSObject();
        ret.put("disponivel", status == BiometricManager.BIOMETRIC_SUCCESS);
        call.resolve(ret);
    }

    @PluginMethod
    public void autenticar(PluginCall call) {
        FragmentActivity act = getActivity();
        if (act == null) {
            JSObject ret = new JSObject();
            ret.put("ok", false);
            ret.put("motivo", "indisponivel");
            call.resolve(ret);
            return;
        }
        String titulo = call.getString("titulo", "Longe & Perto");
        String subtitulo = call.getString("subtitulo", "Confirme sua identidade para abrir");

        act.runOnUiThread(() -> {
            Executor executor = ContextCompat.getMainExecutor(act);
            BiometricPrompt prompt = new BiometricPrompt(
                act,
                executor,
                new BiometricPrompt.AuthenticationCallback() {
                    @Override
                    public void onAuthenticationSucceeded(@NonNull BiometricPrompt.AuthenticationResult result) {
                        super.onAuthenticationSucceeded(result);
                        JSObject ret = new JSObject();
                        ret.put("ok", true);
                        call.resolve(ret);
                    }

                    @Override
                    public void onAuthenticationError(int errorCode, @NonNull CharSequence errString) {
                        super.onAuthenticationError(errorCode, errString);
                        JSObject ret = new JSObject();
                        ret.put("ok", false);
                        ret.put("motivo", errString.toString());
                        call.resolve(ret);
                    }
                }
            );

            BiometricPrompt.PromptInfo info = new BiometricPrompt.PromptInfo.Builder()
                .setTitle(titulo)
                .setSubtitle(subtitulo)
                .setAllowedAuthenticators(AUTH_TYPES)
                .build();

            prompt.authenticate(info);
        });
    }
}

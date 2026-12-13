package io.github.ricardodynt.longeperto;

import android.content.Context;
import android.content.SharedPreferences;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "LongePertoWidget")
public class LongePertoWidgetPlugin extends Plugin {
    @PluginMethod
    public void atualizar(PluginCall call) {
        String titulo = call.getString("titulo", "Longe & Perto");
        String reencontro = call.getString("reencontro", "Marquem o próximo reencontro");
        String carinho = call.getString("carinho", "");

        SharedPreferences prefs = getContext().getSharedPreferences(
            LongePertoWidgetProvider.PREFS_NOME,
            Context.MODE_PRIVATE
        );
        prefs.edit()
            .putString(LongePertoWidgetProvider.CHAVE_TITULO, titulo)
            .putString(LongePertoWidgetProvider.CHAVE_REENCONTRO, reencontro)
            .putString(LongePertoWidgetProvider.CHAVE_CARINHO, carinho)
            .apply();

        LongePertoWidgetProvider.atualizarTodos(getContext());
        JSObject ret = new JSObject();
        ret.put("ok", true);
        call.resolve(ret);
    }
}

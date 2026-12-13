package io.github.ricardodynt.longeperto;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.widget.RemoteViews;

public class LongePertoWidgetProvider extends AppWidgetProvider {
    public static final String PREFS_NOME = "lp_widget";
    public static final String CHAVE_TITULO = "titulo";
    public static final String CHAVE_REENCONTRO = "reencontro";
    public static final String CHAVE_CARINHO = "carinho";

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        for (int appWidgetId : appWidgetIds) {
            atualizarInstancia(context, appWidgetManager, appWidgetId);
        }
    }

    public static void atualizarTodos(Context context) {
        AppWidgetManager mgr = AppWidgetManager.getInstance(context);
        ComponentName comp = new ComponentName(context, LongePertoWidgetProvider.class);
        int[] ids = mgr.getAppWidgetIds(comp);
        if (ids == null || ids.length == 0) return;
        for (int id : ids) {
            atualizarInstancia(context, mgr, id);
        }
    }

    private static void atualizarInstancia(Context context, AppWidgetManager mgr, int appWidgetId) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NOME, Context.MODE_PRIVATE);
        String titulo = prefs.getString(CHAVE_TITULO, "Longe & Perto");
        String reencontro = prefs.getString(CHAVE_REENCONTRO, "Marquem o próximo reencontro");
        String carinho = prefs.getString(CHAVE_CARINHO, "Abra o app para ver o último carinho");

        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_longe_perto);
        views.setTextViewText(R.id.widget_titulo, titulo);
        views.setTextViewText(R.id.widget_reencontro, reencontro);
        views.setTextViewText(R.id.widget_carinho, carinho);

        Intent intent = new Intent(context, MainActivity.class);
        intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pi = PendingIntent.getActivity(
            context,
            0,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        views.setOnClickPendingIntent(R.id.widget_root, pi);
        mgr.updateAppWidget(appWidgetId, views);
    }
}

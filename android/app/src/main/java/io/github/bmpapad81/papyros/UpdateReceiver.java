package io.github.bmpapad81.papyros;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInstaller;

/**
 * Παίρνει από το Android το αποτέλεσμα της εγκατάστασης μιας νέας έκδοσης του Papyros.
 * Αν το Android ζητήσει επιβεβαίωση: την ανοίγει μόνο όταν ο χρήστης είναι μέσα στην εφαρμογή,
 * αλλιώς την κρατά για την επόμενη φορά που θα ανοίξει το Papyros.
 */
public class UpdateReceiver extends BroadcastReceiver {
    static final String ACTION = "io.github.bmpapad81.papyros.UPDATE_STATUS";
    static final String PREFS = "papyros_update";

    @Override
    public void onReceive(Context ctx, Intent intent) {
        int status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
        SharedPreferences.Editor e = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit();
        if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            Intent confirm = intent.getParcelableExtra(Intent.EXTRA_INTENT);
            if (confirm != null && PapyrosPlugin.inForeground) {
                confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                try { ctx.startActivity(confirm); e.putString("status", "confirming"); }
                catch (Exception ex) { e.putString("status", "needsTap"); }
            } else {
                e.putString("status", "needsTap");
            }
        } else if (status == PackageInstaller.STATUS_FAILURE_ABORTED) {
            e.putString("status", "needsTap");   // ο χρήστης πάτησε «Άκυρο»: θα ξαναρωτήσει μέσα στην εφαρμογή
        } else if (status == PackageInstaller.STATUS_SUCCESS) {
            e.putString("status", "done");
        } else {
            e.putString("status", "failed");
            e.putString("message", String.valueOf(intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE)));
        }
        e.apply();
    }
}

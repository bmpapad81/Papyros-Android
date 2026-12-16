package io.github.bmpapad81.papyros;

import android.app.Activity;
import android.content.ClipData;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentSender;
import android.app.PendingIntent;
import android.content.SharedPreferences;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.os.Build;
import android.provider.Settings;
import android.database.Cursor;
import android.net.Uri;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.ParcelFileDescriptor;
import android.print.PageRange;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintDocumentInfo;
import android.print.PrintManager;
import android.provider.DocumentsContract;
import android.provider.OpenableColumns;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.util.Base64;
import android.view.WindowManager;
import androidx.activity.result.ActivityResult;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.IntentSenderRequest;
import androidx.activity.result.contract.ActivityResultContracts;
import com.google.mlkit.vision.documentscanner.GmsDocumentScanner;
import com.google.mlkit.vision.documentscanner.GmsDocumentScannerOptions;
import com.google.mlkit.vision.documentscanner.GmsDocumentScanning;
import com.google.mlkit.vision.documentscanner.GmsDocumentScanningResult;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

/**
 * Γέφυρα του Papyros με το Android: αρχεία (άνοιγμα/αποθήκευση μέσω του συστήματος),
 * «Άνοιγμα με», κοινοποίηση, εκτύπωση, ανάγνωση φωναχτά, οθόνη ανοιχτή.
 * Τα δεδομένα των αρχείων περνούν στη σελίδα ως αρχεία στην προσωρινή μνήμη (cache),
 * που η σελίδα διαβάζει απευθείας, ώστε τα μεγάλα PDF να μην περνούν ως κείμενο.
 */
@CapacitorPlugin(name = "Papyros")
public class PapyrosPlugin extends Plugin {

    private final List<JSObject> pendingFiles = new ArrayList<>();
    private TextToSpeech tts;
    private boolean ttsReady = false;
    private final Map<String, PluginCall> speaking = new HashMap<>();

    private ActivityResultLauncher<IntentSenderRequest> scanLauncher;
    private PluginCall scanCall;

    // αν ο χρήστης είναι μέσα στην εφαρμογή (για την επιβεβαίωση της εγκατάστασης ενημέρωσης)
    static volatile boolean inForeground = true;

    @Override
    protected void handleOnResume() { super.handleOnResume(); inForeground = true; }

    @Override
    protected void handleOnPause() { super.handleOnPause(); inForeground = false; }

    @Override
    public void load() {
        Activity a = getActivity();
        if (a != null) handleIntent(a.getIntent());
        // ο σαρωτής εγγράφων της Google επιστρέφει το αποτέλεσμα εδώ
        scanLauncher = getActivity().registerForActivityResult(new ActivityResultContracts.StartIntentSenderForResult(), result -> {
            PluginCall c = scanCall;
            scanCall = null;
            if (c == null) return;
            JSObject r = new JSObject();
            JSArray pages = new JSArray();
            if (result.getResultCode() == Activity.RESULT_OK) {
                GmsDocumentScanningResult res = GmsDocumentScanningResult.fromActivityResultIntent(result.getData());
                if (res != null && res.getPages() != null) {
                    for (GmsDocumentScanningResult.Page pg : res.getPages()) {
                        try { pages.put(copyToCache(pg.getImageUri()).getString("path")); } catch (Exception ignored) { }
                    }
                }
            }
            r.put("pages", pages);
            c.resolve(r);
        });
    }

    // ---------- Σάρωση με την κάμερα ----------
    @PluginMethod
    public void scanDocument(PluginCall call) {
        try {
            GmsDocumentScannerOptions opts = new GmsDocumentScannerOptions.Builder()
                .setGalleryImportAllowed(true)
                .setPageLimit(call.getInt("pageLimit", 40))
                .setResultFormats(GmsDocumentScannerOptions.RESULT_FORMAT_JPEG)
                .setScannerMode(GmsDocumentScannerOptions.SCANNER_MODE_FULL)
                .build();
            GmsDocumentScanner scanner = GmsDocumentScanning.getClient(opts);
            scanner.getStartScanIntent(getActivity())
                .addOnSuccessListener(sender -> {
                    scanCall = call;
                    scanLauncher.launch(new IntentSenderRequest.Builder(sender).build());
                })
                .addOnFailureListener(e -> rejectScan(call, e));
        } catch (Exception e) {
            rejectScan(call, e);
        }
    }

    // Με υπηρεσίες Google Play: ο σαρωτής απλώς δεν έχει κατέβει ακόμα (την πρώτη φορά κατεβαίνει μόνος του).
    // Χωρίς υπηρεσίες Google Play: ο σαρωτής δεν υπάρχει σε αυτό το κινητό.
    private void rejectScan(PluginCall call, Exception e) {
        boolean gms;
        try { getContext().getPackageManager().getPackageInfo("com.google.android.gms", 0); gms = true; }
        catch (Exception ex) { gms = false; }
        call.reject(String.valueOf(e.getMessage()), gms ? "NOT_READY" : "UNAVAILABLE");
    }

    // χωρίς Google Play Services: απλή φωτογραφία με την κάμερα του κινητού
    private File photoFile;

    @PluginMethod
    public void takePhoto(PluginCall call) {
        try {
            File dir = new File(getContext().getCacheDir(), "scan");
            dir.mkdirs();
            photoFile = new File(dir, UUID.randomUUID().toString().substring(0, 8) + ".jpg");
            Uri out = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", photoFile);
            Intent i = new Intent(android.provider.MediaStore.ACTION_IMAGE_CAPTURE);
            i.putExtra(android.provider.MediaStore.EXTRA_OUTPUT, out);
            i.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
            startActivityForResult(call, i, "photoResult");
        } catch (Exception e) {
            call.reject("Δεν βρέθηκε κάμερα: " + e.getMessage());
        }
    }

    @ActivityCallback
    private void photoResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        JSObject r = new JSObject();
        JSArray pages = new JSArray();
        if (result.getResultCode() == Activity.RESULT_OK && photoFile != null && photoFile.length() > 0) pages.put(photoFile.getAbsolutePath());
        r.put("pages", pages);
        call.resolve(r);
    }

    // ---------- Ενημερώσεις ----------
    @PluginMethod
    public void httpGet(PluginCall call) {
        final String url = call.getString("url");
        new Thread(() -> {
            try {
                HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
                c.setConnectTimeout(15000);
                c.setReadTimeout(20000);
                c.setRequestProperty("Accept", "application/vnd.github+json, application/json");
                c.setRequestProperty("User-Agent", "Papyros-Android");
                c.setInstanceFollowRedirects(true);
                int code = c.getResponseCode();
                if (code != 200) throw new Exception("HTTP " + code);
                java.io.ByteArrayOutputStream bos = new java.io.ByteArrayOutputStream();
                try (InputStream in = c.getInputStream()) { copy(in, bos); }
                JSObject r = new JSObject();
                r.put("text", bos.toString("UTF-8"));
                call.resolve(r);
            } catch (Exception e) {
                call.reject("Δεν υπάρχει σύνδεση: " + e.getMessage());
            }
        }).start();
    }

    @PluginMethod
    public void isWifi(PluginCall call) {
        boolean wifi = false;
        try {
            ConnectivityManager cm = (ConnectivityManager) getContext().getSystemService(Context.CONNECTIVITY_SERVICE);
            Network n = cm.getActiveNetwork();
            NetworkCapabilities nc = n == null ? null : cm.getNetworkCapabilities(n);
            wifi = nc != null && (nc.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) || nc.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET));
        } catch (Exception ignored) { }
        JSObject r = new JSObject();
        r.put("wifi", wifi);
        call.resolve(r);
    }

    private volatile boolean downloadCancelled = false;

    @PluginMethod
    public void downloadUpdate(PluginCall call) {
        final String url = call.getString("url");
        final String sha = call.getString("sha256", "").toLowerCase(Locale.ROOT);
        downloadCancelled = false;
        new Thread(() -> {
            try {
                File dir = new File(getContext().getCacheDir(), "update");
                dir.mkdirs();
                File out = new File(dir, "papyros-update.apk");
                if (!sha.isEmpty() && out.exists() && sha.equals(sha256Of(out))) {   // έχει ήδη κατέβει
                    JSObject r = new JSObject();
                    r.put("path", out.getAbsolutePath());
                    call.resolve(r);
                    return;
                }
                HttpURLConnection c = null;
                String u = url;
                for (int hop = 0; hop < 6; hop++) {   // οι λήψεις του GitHub περνούν από ανακατεύθυνση σε άλλο διακομιστή
                    c = (HttpURLConnection) new URL(u).openConnection();
                    c.setInstanceFollowRedirects(false);
                    c.setConnectTimeout(15000);
                    c.setReadTimeout(30000);
                    c.setRequestProperty("User-Agent", "Papyros-Android");
                    int code = c.getResponseCode();
                    if (code >= 300 && code < 400) { u = new URL(new URL(u), c.getHeaderField("Location")).toString(); c.disconnect(); continue; }
                    if (code != 200) throw new Exception("HTTP " + code);
                    break;
                }
                long total = c.getContentLengthLong();
                MessageDigest md = MessageDigest.getInstance("SHA-256");
                long done = 0, lastNote = 0;
                try (InputStream in = c.getInputStream(); OutputStream os = new FileOutputStream(out)) {
                    byte[] buf = new byte[65536];
                    int n;
                    while ((n = in.read(buf)) > 0) {
                        if (downloadCancelled) throw new Exception("cancelled");
                        os.write(buf, 0, n);
                        md.update(buf, 0, n);
                        done += n;
                        if (done - lastNote > 200000 || done == total) {
                            lastNote = done;
                            JSObject p = new JSObject();
                            p.put("done", done);
                            p.put("total", total);
                            notifyListeners("updateProgress", p);
                        }
                    }
                }
                StringBuilder hex = new StringBuilder();
                for (byte b : md.digest()) hex.append(String.format("%02x", b));
                if (!sha.isEmpty() && !sha.equals(hex.toString())) {
                    out.delete();
                    throw new Exception("Το αρχείο της ενημέρωσης δεν είναι σωστό (έλεγχος SHA-256)");
                }
                JSObject r = new JSObject();
                r.put("path", out.getAbsolutePath());
                call.resolve(r);
            } catch (Exception e) {
                if ("cancelled".equals(e.getMessage())) call.reject("cancelled", "CANCELLED");
                else call.reject(String.valueOf(e.getMessage()));
            }
        }).start();
    }

    @PluginMethod
    public void cancelDownload(PluginCall call) {
        downloadCancelled = true;
        call.resolve();
    }

    @PluginMethod
    public void canInstall(PluginCall call) {
        JSObject r = new JSObject();
        r.put("allowed", Build.VERSION.SDK_INT < Build.VERSION_CODES.O || getContext().getPackageManager().canRequestPackageInstalls());
        call.resolve(r);
    }

    private static String sha256Of(File f) throws Exception {
        MessageDigest md = MessageDigest.getInstance("SHA-256");
        try (InputStream in = new FileInputStream(f)) {
            byte[] buf = new byte[65536];
            int n;
            while ((n = in.read(buf)) > 0) md.update(buf, 0, n);
        }
        StringBuilder hex = new StringBuilder();
        for (byte b : md.digest()) hex.append(String.format("%02x", b));
        return hex.toString();
    }

    /**
     * Εγκατάσταση της νέας έκδοσης μέσω του PackageInstaller.
     * silent: χωρίς ερώτηση (Android 12+, όταν το Papyros ενημερώνει τον εαυτό του).
     * Αν το Android ζητήσει επιβεβαίωση, την παίρνει το UpdateReceiver.
     */
    @PluginMethod
    public void installUpdate(PluginCall call) {
        String path = call.getString("path");
        boolean silent = Boolean.TRUE.equals(call.getBoolean("silent", false));
        try {
            Context ctx = getContext();
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !ctx.getPackageManager().canRequestPackageInstalls()) {
                if (!silent) {
                    Intent s = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + ctx.getPackageName()));
                    s.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    getActivity().startActivity(s);
                }
                JSObject r = new JSObject();
                r.put("needsPermission", true);
                call.resolve(r);
                return;
            }
            File apk = new File(path);
            ctx.getSharedPreferences(UpdateReceiver.PREFS, Context.MODE_PRIVATE).edit().putString("status", "installing").remove("message").apply();
            PackageInstaller installer = ctx.getPackageManager().getPackageInstaller();
            PackageInstaller.SessionParams params = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
            params.setAppPackageName(ctx.getPackageName());
            params.setSize(apk.length());
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                params.setRequireUserAction(silent
                    ? PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED
                    : PackageInstaller.SessionParams.USER_ACTION_REQUIRED);
            }
            int id = installer.createSession(params);
            try (PackageInstaller.Session session = installer.openSession(id)) {
                try (InputStream in = new FileInputStream(apk); OutputStream os = session.openWrite("papyros.apk", 0, apk.length())) {
                    copy(in, os);
                    session.fsync(os);
                }
                Intent done = new Intent(ctx, UpdateReceiver.class).setAction(UpdateReceiver.ACTION);
                int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S ? PendingIntent.FLAG_MUTABLE : 0);
                PendingIntent pi = PendingIntent.getBroadcast(ctx, id, done, flags);
                session.commit(pi.getIntentSender());
            }
            JSObject r = new JSObject();
            r.put("started", true);
            call.resolve(r);
        } catch (Exception e) {
            call.reject("Δεν ξεκίνησε η εγκατάσταση: " + e.getMessage());
        }
    }

    // τι έγινε με την τελευταία εγκατάσταση ενημέρωσης (και το σβήνει, για να φανεί μία φορά)
    @PluginMethod
    public void updateStatus(PluginCall call) {
        SharedPreferences p = getContext().getSharedPreferences(UpdateReceiver.PREFS, Context.MODE_PRIVATE);
        JSObject r = new JSObject();
        r.put("status", p.getString("status", ""));
        r.put("message", p.getString("message", ""));
        if (!"installing".equals(p.getString("status", ""))) p.edit().remove("status").remove("message").apply();
        call.resolve(r);
    }

    // σβήνει το αρχείο εγκατάστασης που κατέβηκε (π.χ. μετά την ενημέρωση)
    @PluginMethod
    public void clearUpdate(PluginCall call) {
        File dir = new File(getContext().getCacheDir(), "update");
        File[] files = dir.listFiles();
        if (files != null) for (File f : files) f.delete();
        call.resolve();
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        handleIntent(intent);
    }

    // ---------- «Άνοιγμα με» / «Κοινοποίηση προς» Papyros ----------
    private void handleIntent(Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        List<Uri> uris = new ArrayList<>();
        if (Intent.ACTION_VIEW.equals(action) && intent.getData() != null) uris.add(intent.getData());
        else if (Intent.ACTION_SEND.equals(action)) {
            Uri u = intent.getParcelableExtra(Intent.EXTRA_STREAM);
            if (u != null) uris.add(u);
        } else if (Intent.ACTION_SEND_MULTIPLE.equals(action)) {
            ArrayList<Uri> list = intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
            if (list != null) uris.addAll(list);
        }
        if (uris.isEmpty()) return;
        // για να μην ξανανοίξει το ίδιο αρχείο αν ξαναφτιαχτεί η δραστηριότητα
        intent.setAction(Intent.ACTION_MAIN);
        intent.setData(null);
        JSArray files = new JSArray();
        String via = Intent.ACTION_VIEW.equals(action) ? "view" : "share";
        String from = sourceAppLabel();
        for (Uri u : uris) {
            try {
                JSObject f = copyToCache(u);
                // τα αρχεία από άλλη εφαρμογή συνήθως δεν επιτρέπουν εγγραφή: η αποθήκευση θα ζητήσει νέο αρχείο
                f.put("writable", false);
                f.put("via", via);
                if (from != null) f.put("from", from);
                files.put(f);
                synchronized (pendingFiles) { pendingFiles.add(f); }
            } catch (Exception e) {
                JSObject err = new JSObject();
                err.put("error", String.valueOf(e.getMessage()));
                notifyListeners("fileError", err);
            }
        }
        JSObject data = new JSObject();
        data.put("files", files);
        notifyListeners("filesOpened", data);
    }

    // όνομα της εφαρμογής που έστειλε το αρχείο (π.χ. «Gmail»), αν το δίνει το Android
    private String sourceAppLabel() {
        try {
            Activity a = getActivity();
            if (a == null) return null;
            Uri ref = a.getReferrer();
            if (ref == null || !"android-app".equals(ref.getScheme())) return null;
            String pkg = ref.getHost();
            if (pkg == null || pkg.equals(getContext().getPackageName())) return null;
            android.content.pm.PackageManager pm = getContext().getPackageManager();
            return String.valueOf(pm.getApplicationLabel(pm.getApplicationInfo(pkg, 0)));
        } catch (Exception e) { return null; }
    }

    @PluginMethod
    public void takePendingFiles(PluginCall call) {
        JSArray arr = new JSArray();
        synchronized (pendingFiles) {
            for (JSObject f : pendingFiles) arr.put(f);
            pendingFiles.clear();
        }
        JSObject ret = new JSObject();
        ret.put("files", arr);
        call.resolve(ret);
    }

    // ---------- Άνοιγμα αρχείων ----------
    @PluginMethod
    public void openDocument(PluginCall call) {
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        i.addCategory(Intent.CATEGORY_OPENABLE);
        String type = call.getString("type", "pdf");
        if ("images".equals(type)) {
            i.setType("image/*");
        } else if ("pdf".equals(type)) {
            i.setType("application/pdf");
        } else if ("dxf".equals(type)) {
            // τα DXF συχνά δεν έχουν σωστό τύπο (application/octet-stream): δείχνουμε όλα τα αρχεία
            i.setType("*/*");
        } else if ("office".equals(type)) {
            i.setType("*/*");
            i.putExtra(Intent.EXTRA_MIME_TYPES, new String[] {
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                "application/vnd.openxmlformats-officedocument.presentationml.presentation",
                "application/msword", "application/vnd.ms-excel", "application/vnd.ms-powerpoint" });
        } else {
            i.setType("*/*");
            i.putExtra(Intent.EXTRA_MIME_TYPES, new String[] { "application/pdf", "image/*",
                "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "application/msword",
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "application/vnd.ms-excel",
                "application/vnd.openxmlformats-officedocument.presentationml.presentation", "application/vnd.ms-powerpoint",
                "image/vnd.dxf", "application/dxf", "application/x-dxf", "image/x-dxf" });
        }
        i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, call.getBoolean("multiple", false));
        // «Λήψεις»: η επιλογή αρχείων ανοίγει κατευθείαν στον φάκελο Λήψεις
        if ("downloads".equals(call.getString("initial", "")) && Build.VERSION.SDK_INT >= 26) {
            i.putExtra(android.provider.DocumentsContract.EXTRA_INITIAL_URI,
                Uri.parse("content://com.android.externalstorage.documents/document/primary%3ADownload"));
        }
        i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
        startActivityForResult(call, i, "openResult");
    }

    @ActivityCallback
    private void openResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        JSArray files = new JSArray();
        Intent data = result.getData();
        if (result.getResultCode() != Activity.RESULT_OK || data == null) {
            JSObject r = new JSObject();
            r.put("files", files);
            call.resolve(r);
            return;
        }
        List<Uri> uris = new ArrayList<>();
        ClipData clip = data.getClipData();
        if (clip != null) for (int k = 0; k < clip.getItemCount(); k++) uris.add(clip.getItemAt(k).getUri());
        else if (data.getData() != null) uris.add(data.getData());
        try {
            for (Uri u : uris) {
                boolean writable = persist(u, data.getFlags());
                JSObject f = copyToCache(u);
                f.put("writable", writable);
                files.put(f);
            }
            JSObject r = new JSObject();
            r.put("files", files);
            call.resolve(r);
        } catch (Exception e) {
            call.reject("Δεν ήταν δυνατό το άνοιγμα: " + e.getMessage());
        }
    }

    private boolean persist(Uri u, int flags) {
        ContentResolver cr = getContext().getContentResolver();
        try {
            cr.takePersistableUriPermission(u, Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
            return true;
        } catch (Exception e) {
            try { cr.takePersistableUriPermission(u, Intent.FLAG_GRANT_READ_URI_PERMISSION); } catch (Exception ignored) { }
            return false;
        }
    }

    @PluginMethod
    public void readUri(PluginCall call) {
        String uri = call.getString("uri");
        if (uri == null) { call.reject("Λείπει το αρχείο"); return; }
        try {
            call.resolve(copyToCache(Uri.parse(uri)));
        } catch (Exception e) {
            call.reject("Το αρχείο δεν βρέθηκε: " + e.getMessage());
        }
    }

    private JSObject copyToCache(Uri u) throws Exception {
        String name = displayName(u);
        File dir = new File(getContext().getCacheDir(), "in");
        if (!dir.exists()) dir.mkdirs();
        File out = new File(dir, UUID.randomUUID().toString().substring(0, 8) + "-" + safe(name));
        try (InputStream in = getContext().getContentResolver().openInputStream(u); OutputStream os = new FileOutputStream(out)) {
            if (in == null) throw new Exception("χωρίς δεδομένα");
            copy(in, os);
        }
        JSObject f = new JSObject();
        f.put("uri", u.toString());
        f.put("name", name);
        f.put("path", out.getAbsolutePath());
        f.put("size", out.length());
        return f;
    }

    private String displayName(Uri u) {
        String name = null;
        if ("content".equals(u.getScheme())) {
            try (Cursor c = getContext().getContentResolver().query(u, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) {
                if (c != null && c.moveToFirst()) name = c.getString(0);
            } catch (Exception ignored) { }
        }
        if (name == null) name = u.getLastPathSegment();
        if (name == null || name.isEmpty()) name = "έγγραφο.pdf";
        return name;
    }

    private static String safe(String n) {
        return n.replaceAll("[\\\\/:*?\"<>|]", "_");
    }

    private static void copy(InputStream in, OutputStream os) throws Exception {
        byte[] buf = new byte[65536];
        int n;
        while ((n = in.read(buf)) > 0) os.write(buf, 0, n);
    }

    // ---------- Αποθήκευση ----------
    @PluginMethod
    public void writeUri(PluginCall call) {
        String uri = call.getString("uri");
        String data = call.getString("data");
        if (uri == null || data == null) { call.reject("Λείπουν δεδομένα"); return; }
        try (OutputStream os = getContext().getContentResolver().openOutputStream(Uri.parse(uri), "wt")) {
            if (os == null) throw new Exception("δεν επιτρέπεται η εγγραφή");
            os.write(Base64.decode(data, Base64.DEFAULT));
            call.resolve();
        } catch (Exception e) {
            call.reject("Δεν ήταν δυνατή η αποθήκευση: " + e.getMessage());
        }
    }

    @PluginMethod
    public void createDocument(PluginCall call) {
        Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        i.addCategory(Intent.CATEGORY_OPENABLE);
        i.setType(call.getString("mime", "application/pdf"));
        i.putExtra(Intent.EXTRA_TITLE, call.getString("name", "έγγραφο.pdf"));
        startActivityForResult(call, i, "createResult");
    }

    @ActivityCallback
    private void createResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result.getData();
        JSObject r = new JSObject();
        if (result.getResultCode() != Activity.RESULT_OK || data == null || data.getData() == null) {
            call.resolve(r);
            return;
        }
        Uri u = data.getData();
        persist(u, data.getFlags());
        r.put("uri", u.toString());
        r.put("name", displayName(u));
        call.resolve(r);
    }

    @PluginMethod
    public void pickFolder(PluginCall call) {
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        i.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
        startActivityForResult(call, i, "folderResult");
    }

    @ActivityCallback
    private void folderResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result.getData();
        JSObject r = new JSObject();
        if (result.getResultCode() == Activity.RESULT_OK && data != null && data.getData() != null) {
            persist(data.getData(), data.getFlags());
            r.put("uri", data.getData().toString());
        }
        call.resolve(r);
    }

    @PluginMethod
    public void writeInFolder(PluginCall call) {
        String tree = call.getString("tree");
        String name = call.getString("name", "αρχείο");
        String mime = call.getString("mime", "application/octet-stream");
        String data = call.getString("data");
        if (tree == null || data == null) { call.reject("Λείπουν δεδομένα"); return; }
        try {
            Uri t = Uri.parse(tree);
            Uri parent = DocumentsContract.buildDocumentUriUsingTree(t, DocumentsContract.getTreeDocumentId(t));
            Uri doc = DocumentsContract.createDocument(getContext().getContentResolver(), parent, mime, name);
            if (doc == null) throw new Exception("δεν δημιουργήθηκε το αρχείο");
            try (OutputStream os = getContext().getContentResolver().openOutputStream(doc, "wt")) {
                if (os == null) throw new Exception("δεν επιτρέπεται η εγγραφή");
                os.write(Base64.decode(data, Base64.DEFAULT));
            }
            JSObject r = new JSObject();
            r.put("uri", doc.toString());
            call.resolve(r);
        } catch (Exception e) {
            call.reject("Δεν ήταν δυνατή η αποθήκευση: " + e.getMessage());
        }
    }

    // ---------- Προσωρινά αρχεία, κοινοποίηση, εκτύπωση ----------
    @PluginMethod
    public void writeCache(PluginCall call) {
        String name = call.getString("name", "αρχείο");
        String data = call.getString("data");
        if (data == null) { call.reject("Λείπουν δεδομένα"); return; }
        try {
            File dir = new File(getContext().getCacheDir(), "out/" + UUID.randomUUID().toString().substring(0, 8));
            dir.mkdirs();
            File f = new File(dir, safe(name));
            try (OutputStream os = new FileOutputStream(f)) { os.write(Base64.decode(data, Base64.DEFAULT)); }
            JSObject r = new JSObject();
            r.put("path", f.getAbsolutePath());
            call.resolve(r);
        } catch (Exception e) {
            call.reject(String.valueOf(e.getMessage()));
        }
    }

    @PluginMethod
    public void share(PluginCall call) {
        try {
            JSArray paths = call.getArray("paths");
            String mime = call.getString("mime", "application/pdf");
            ArrayList<Uri> uris = new ArrayList<>();
            for (int k = 0; k < paths.length(); k++) {
                File f = new File(paths.getString(k));
                uris.add(FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", f));
            }
            Intent i;
            if (uris.size() == 1) {
                i = new Intent(Intent.ACTION_SEND);
                i.putExtra(Intent.EXTRA_STREAM, uris.get(0));
                i.setClipData(ClipData.newRawUri("", uris.get(0)));
            } else {
                i = new Intent(Intent.ACTION_SEND_MULTIPLE);
                i.putParcelableArrayListExtra(Intent.EXTRA_STREAM, uris);
                ClipData cd = ClipData.newRawUri("", uris.get(0));
                for (int k = 1; k < uris.size(); k++) cd.addItem(new ClipData.Item(uris.get(k)));
                i.setClipData(cd);
            }
            i.setType(mime);
            i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            // αποστολή με email: παραλήπτης, θέμα και μήνυμα έτοιμα
            String email = call.getString("email", "");
            if (email != null && !email.isEmpty()) i.putExtra(Intent.EXTRA_EMAIL, new String[] { email });
            String subject = call.getString("subject", null);
            if (subject != null && !subject.isEmpty()) i.putExtra(Intent.EXTRA_SUBJECT, subject);
            String text = call.getString("text", null);
            if (text != null && !text.isEmpty()) i.putExtra(Intent.EXTRA_TEXT, text);
            if (Boolean.TRUE.equals(call.getBoolean("emailOnly", false))) {
                // μόνο εφαρμογές email στη λίστα
                i.setSelector(new Intent(Intent.ACTION_SENDTO, Uri.parse("mailto:")));
            }
            Intent chooser = Intent.createChooser(i, call.getString("title", "Κοινοποίηση"));
            chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            getActivity().startActivity(chooser);
            call.resolve();
        } catch (Exception e) {
            call.reject("Δεν ήταν δυνατή η κοινοποίηση: " + e.getMessage());
        }
    }

    // Χρώματα από την ταπετσαρία (Material You, Android 12+)
    @PluginMethod
    public void dynamicColors(PluginCall call) {
        JSObject r = new JSObject();
        if (Build.VERSION.SDK_INT >= 31) {
            try {
                Context c = getContext();
                r.put("light", String.format("#%06X", 0xFFFFFF & c.getColor(android.R.color.system_accent1_600)));
                r.put("dark", String.format("#%06X", 0xFFFFFF & c.getColor(android.R.color.system_accent1_200)));
            } catch (Exception e) { /* χωρίς χρώματα συστήματος */ }
        }
        call.resolve(r);
    }

    @PluginMethod
    public void print(PluginCall call) {
        final String path = call.getString("path");
        final String name = call.getString("name", "Papyros");
        if (path == null) { call.reject("Λείπει το αρχείο"); return; }
        getActivity().runOnUiThread(() -> {
            try {
                PrintManager pm = (PrintManager) getActivity().getSystemService(Context.PRINT_SERVICE);
                pm.print(name, new PrintDocumentAdapter() {
                    @Override
                    public void onLayout(PrintAttributes oldA, PrintAttributes newA, CancellationSignal cancel, LayoutResultCallback cb, Bundle extras) {
                        if (cancel.isCanceled()) { cb.onLayoutCancelled(); return; }
                        cb.onLayoutFinished(new PrintDocumentInfo.Builder(name).setContentType(PrintDocumentInfo.CONTENT_TYPE_DOCUMENT).build(), true);
                    }

                    @Override
                    public void onWrite(PageRange[] pages, ParcelFileDescriptor dest, CancellationSignal cancel, WriteResultCallback cb) {
                        try (InputStream in = new FileInputStream(path); OutputStream os = new FileOutputStream(dest.getFileDescriptor())) {
                            copy(in, os);
                            cb.onWriteFinished(new PageRange[] { PageRange.ALL_PAGES });
                        } catch (Exception e) {
                            cb.onWriteFailed(e.getMessage());
                        }
                    }
                }, null);
                call.resolve();
            } catch (Exception e) {
                call.reject("Δεν ήταν δυνατή η εκτύπωση: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void openUrl(PluginCall call) {
        try {
            Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(call.getString("url", "")));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getActivity().startActivity(i);
            call.resolve();
        } catch (Exception e) {
            call.reject(String.valueOf(e.getMessage()));
        }
    }

    @PluginMethod
    public void keepAwake(PluginCall call) {
        final boolean on = call.getBoolean("on", false);
        getActivity().runOnUiThread(() -> {
            if (on) getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            else getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            call.resolve();
        });
    }

    @PluginMethod
    public void moveToBack(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            getActivity().moveTaskToBack(true);
            call.resolve();
        });
    }

    // ---------- Ανάγνωση φωναχτά ----------
    private void withTts(Runnable r, PluginCall call) {
        if (tts != null && ttsReady) { r.run(); return; }
        if (tts == null) {
            tts = new TextToSpeech(getContext(), status -> {
                ttsReady = status == TextToSpeech.SUCCESS;
                if (ttsReady) {
                    tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                        @Override public void onStart(String id) { }
                        @Override public void onDone(String id) { finish(id, null); }
                        @Override public void onError(String id) { finish(id, "error"); }
                        @Override public void onStop(String id, boolean interrupted) { finish(id, null); }
                    });
                    r.run();
                } else if (call != null) call.reject("Δεν υπάρχει μηχανή ομιλίας στο κινητό");
            });
        } else if (call != null) call.reject("Η μηχανή ομιλίας δεν είναι έτοιμη");
    }

    private void finish(String id, String err) {
        PluginCall c;
        synchronized (speaking) { c = speaking.remove(id); }
        if (c == null) return;
        JSObject r = new JSObject();
        r.put("ok", err == null);
        c.resolve(r);
    }

    @PluginMethod
    public void speak(PluginCall call) {
        final String text = call.getString("text", "");
        final String lang = call.getString("lang", "el-GR");
        final float rate = call.getFloat("rate", 1.0f);
        withTts(() -> {
            tts.setLanguage(Locale.forLanguageTag(lang));
            tts.setSpeechRate(rate);
            String id = UUID.randomUUID().toString();
            synchronized (speaking) { speaking.put(id, call); }
            if (tts.speak(text, TextToSpeech.QUEUE_ADD, null, id) != TextToSpeech.SUCCESS) finish(id, "error");
        }, call);
    }

    @PluginMethod
    public void stopSpeaking(PluginCall call) {
        if (tts != null) tts.stop();
        List<String> ids;
        synchronized (speaking) { ids = new ArrayList<>(speaking.keySet()); }
        for (String id : ids) finish(id, null);
        call.resolve();
    }

    @Override
    protected void handleOnDestroy() {
        if (tts != null) { tts.shutdown(); tts = null; }
        super.handleOnDestroy();
    }
}

package in.bharose.core;

import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Rect;
import android.net.Uri;
import android.provider.OpenableColumns;
import android.util.Base64;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.Text;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.latin.TextRecognizerOptions;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.List;

/**
 * Bharose native layer, shared by every Bharose app.
 *  - read(base64): on-device text reading (ML Kit), works offline.
 *  - takeShared(): files shared into the app (WhatsApp → Share → Bharose).
 *  - "shared" event: a file was shared while the app was open.
 */
@CapacitorPlugin(name = "BharoseNative")
public class BharoseNativePlugin extends Plugin {

    private static final int MAX_FILES = 10;
    private static final long MAX_BYTES = 15L * 1024 * 1024;
    private static final List<JSObject> pending = new ArrayList<>();
    private static BharoseNativePlugin live;

    @Override
    public void load() { live = this; }

    // ---- files shared into the app ----
    static void keepShared(Context ctx, Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        List<Uri> uris = new ArrayList<>();
        if (Intent.ACTION_SEND.equals(action)) {
            Uri u = intent.getParcelableExtra(Intent.EXTRA_STREAM);
            if (u != null) uris.add(u);
        } else if (Intent.ACTION_SEND_MULTIPLE.equals(action)) {
            ArrayList<Uri> list = intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
            if (list != null) uris.addAll(list);
        } else {
            return;
        }
        int added = 0;
        synchronized (pending) {
            pending.clear();
            for (Uri u : uris) {
                if (added >= MAX_FILES) break;
                JSObject f = readUri(ctx, u, intent.getType());
                if (f != null) { pending.add(f); added++; }
            }
        }
        intent.setAction(null); // handle once
        if (added > 0 && live != null) live.notifyListeners("shared", new JSObject(), true);
    }

    private static JSObject readUri(Context ctx, Uri uri, String fallbackType) {
        try (InputStream in = ctx.getContentResolver().openInputStream(uri)) {
            if (in == null) return null;
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[16384];
            long total = 0; int n;
            while ((n = in.read(buf)) > 0) {
                total += n;
                if (total > MAX_BYTES) return null;
                out.write(buf, 0, n);
            }
            String type = ctx.getContentResolver().getType(uri);
            if (type == null) type = fallbackType;
            JSObject f = new JSObject();
            f.put("name", fileName(ctx, uri));
            f.put("type", type == null ? "" : type);
            f.put("data", Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP));
            return f;
        } catch (Exception e) {
            return null;
        }
    }

    private static String fileName(Context ctx, Uri uri) {
        try (Cursor c = ctx.getContentResolver().query(uri, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) {
            if (c != null && c.moveToFirst()) { String s = c.getString(0); if (s != null) return s; }
        } catch (Exception ignored) { }
        return "file";
    }

    @PluginMethod
    public void takeShared(PluginCall call) {
        JSArray files = new JSArray();
        synchronized (pending) {
            for (JSObject f : pending) files.put(f);
            pending.clear();
        }
        JSObject ret = new JSObject();
        ret.put("files", files);
        call.resolve(ret);
    }

    // ---- on-device text reading ----
    @PluginMethod
    public void read(PluginCall call) {
        String b64 = call.getString("base64");
        if (b64 == null || b64.isEmpty()) { call.reject("No image"); return; }
        int comma = b64.indexOf(',');
        if (b64.startsWith("data:") && comma > 0) b64 = b64.substring(comma + 1);
        Bitmap bmp;
        try {
            byte[] bytes = Base64.decode(b64, Base64.DEFAULT);
            bmp = BitmapFactory.decodeByteArray(bytes, 0, bytes.length);
        } catch (Exception e) { call.reject("Bad image"); return; }
        if (bmp == null) { call.reject("Bad image"); return; }

        TextRecognizer reader = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS);
        reader.process(InputImage.fromBitmap(bmp, 0))
            .addOnSuccessListener(text -> {
                JSArray lines = new JSArray();
                for (Text.TextBlock block : text.getTextBlocks()) {
                    for (Text.Line line : block.getLines()) {
                        JSObject l = new JSObject();
                        l.put("text", line.getText());
                        Rect r = line.getBoundingBox();
                        if (r != null) { l.put("x", r.left); l.put("y", r.top); l.put("w", r.width()); l.put("h", r.height()); }
                        lines.put(l);
                    }
                }
                JSObject ret = new JSObject();
                ret.put("text", text.getText());
                ret.put("lines", lines);
                ret.put("width", bmp.getWidth());
                ret.put("height", bmp.getHeight());
                call.resolve(ret);
                reader.close();
            })
            .addOnFailureListener(e -> { call.reject(e.getMessage()); reader.close(); });
    }
}

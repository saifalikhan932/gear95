package com.gear95.app;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.database.Cursor;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;

@CapacitorPlugin(name = "Gear95Downloads")
public class Gear95DownloadsPlugin extends Plugin {

    @PluginMethod
    @SuppressWarnings("deprecation")
    public void saveToDownloads(PluginCall call) {
        String rawFileName = call.getString("fileName", "gear95-export.pdf");
        String base64Data = call.getString("base64Data");
        String mimeType = call.getString("mimeType", "application/pdf");

        if (base64Data == null || base64Data.trim().isEmpty()) {
            call.reject("Missing file data");
            return;
        }

        String safeFileName = (rawFileName == null ? "gear95-export.pdf" : rawFileName)
                .replaceAll("[<>:\"/\\\\|?*\\x00-\\x1F]", "_")
                .trim();
        if (safeFileName.isEmpty()) {
            safeFileName = "gear95-export.pdf";
        }
        String safeMime = (mimeType == null || mimeType.trim().isEmpty())
                ? "application/pdf"
                : mimeType.trim();

        byte[] bytes;
        try {
            String cleanB64 = base64Data.contains(",")
                    ? base64Data.substring(base64Data.indexOf(",") + 1)
                    : base64Data;
            bytes = Base64.decode(cleanB64, Base64.DEFAULT);
        } catch (Exception e) {
            call.reject("Failed to decode base64 file payload: " + e.getMessage(), e);
            return;
        }

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ContentResolver resolver = getContext().getContentResolver();
                ContentValues values = new ContentValues();
                values.put(MediaStore.MediaColumns.DISPLAY_NAME, safeFileName);
                values.put(MediaStore.MediaColumns.MIME_TYPE, safeMime);
                values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                values.put(MediaStore.MediaColumns.IS_PENDING, 1);

                Uri itemUri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                if (itemUri == null) {
                    call.reject("MediaStore failed to allocate file inside Downloads folder.");
                    return;
                }

                try (OutputStream out = resolver.openOutputStream(itemUri)) {
                    if (out == null) {
                        throw new IllegalStateException("Unable to open output stream for Downloads URI.");
                    }
                    out.write(bytes);
                    out.flush();
                } catch (Exception writeErr) {
                    try {
                        resolver.delete(itemUri, null, null);
                    } catch (Exception ignored) {
                        // ignore cleanup error
                    }
                    throw writeErr;
                }

                ContentValues releaseValues = new ContentValues();
                releaseValues.put(MediaStore.MediaColumns.IS_PENDING, 0);
                resolver.update(itemUri, releaseValues, null, null);

                String actualName = safeFileName;
                String resolvedPath = null;
                try (Cursor cursor = resolver.query(
                        itemUri,
                        new String[]{MediaStore.MediaColumns.DISPLAY_NAME, MediaStore.MediaColumns.DATA},
                        null,
                        null,
                        null
                )) {
                    if (cursor != null && cursor.moveToFirst()) {
                        int nameIdx = cursor.getColumnIndex(MediaStore.MediaColumns.DISPLAY_NAME);
                        if (nameIdx >= 0 && cursor.getString(nameIdx) != null) {
                            actualName = cursor.getString(nameIdx);
                        }
                        int dataIdx = cursor.getColumnIndex(MediaStore.MediaColumns.DATA);
                        if (dataIdx >= 0) {
                            resolvedPath = cursor.getString(dataIdx);
                        }
                    }
                } catch (Exception ignored) {
                    // Metadata query optional on some Android OEMs
                }

                String fileUri = (resolvedPath != null && !resolvedPath.isEmpty())
                        ? Uri.fromFile(new File(resolvedPath)).toString()
                        : "";

                JSObject res = new JSObject();
                res.put("uri", itemUri.toString());
                res.put("contentUri", itemUri.toString());
                res.put("fileUri", fileUri);
                res.put("fileName", actualName);
                res.put("locationLabel", "Downloads/" + actualName);
                call.resolve(res);
                return;
            }

            // Legacy Android <= 9 (API < 29): save directly into public Download/<filename>
            File downloadsDir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
            if (!downloadsDir.exists()) {
                downloadsDir.mkdirs();
            }

            File outFile = resolveUniqueFile(downloadsDir, safeFileName);
            try (FileOutputStream fos = new FileOutputStream(outFile)) {
                fos.write(bytes);
                fos.flush();
            }

            MediaScannerConnection.scanFile(
                    getContext(),
                    new String[]{outFile.getAbsolutePath()},
                    new String[]{safeMime},
                    null
            );

            String fileUri = Uri.fromFile(outFile).toString();
            JSObject res = new JSObject();
            res.put("uri", fileUri);
            res.put("contentUri", "");
            res.put("fileUri", fileUri);
            res.put("fileName", outFile.getName());
            res.put("locationLabel", "Downloads/" + outFile.getName());
            call.resolve(res);
        } catch (Exception err) {
            call.reject("Could not save to public Downloads folder: " + err.getMessage(), err);
        }
    }

    private File resolveUniqueFile(File dir, String fileName) {
        File candidate = new File(dir, fileName);
        if (!candidate.exists()) {
            return candidate;
        }
        int dot = fileName.lastIndexOf('.');
        String stem = dot > 0 ? fileName.substring(0, dot) : fileName;
        String ext = dot > 0 ? fileName.substring(dot) : "";
        int counter = 1;
        while (candidate.exists() && counter < 500) {
            candidate = new File(dir, stem + " (" + counter + ")" + ext);
            counter++;
        }
        return candidate;
    }
}

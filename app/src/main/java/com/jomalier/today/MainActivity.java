package com.jomalier.today;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.provider.AlarmClock;
import android.provider.CalendarContract;
import android.speech.RecognizerIntent;
import android.speech.RecognitionListener;
import android.speech.SpeechRecognizer;
import android.Manifest;
import android.content.pm.PackageManager;
import android.os.Handler;
import android.os.Looper;
import android.view.WindowManager;
import android.media.AudioFormat;
import android.media.AudioRecord;
import android.media.MediaCodecInfo;
import android.media.MediaMuxer;
import android.media.MediaCodec;
import android.media.MediaExtractor;
import android.media.MediaFormat;
import android.media.MediaPlayer;
import android.media.MediaRecorder;
import android.os.Build;
import android.os.ParcelFileDescriptor;
import java.io.File;
import java.io.InputStream;
import java.io.OutputStream;
import android.database.Cursor;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.content.ClipData;
import androidx.core.content.FileProvider;
import org.json.JSONObject;
import java.io.FileOutputStream;
import java.nio.ByteBuffer;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import androidx.webkit.WebViewAssetLoader;

import java.util.ArrayList;
import java.util.Locale;

/** Hosts the Today web app from the APK's assets, with native alarms and voice input. */
public class MainActivity extends Activity {
    private static final int REQ_SPEECH = 41;
    private static final int REQ_FILE = 42;
    private ValueCallback<Uri[]> fileCb;
    private static final int REQ_MIC = 43;
    private SpeechRecognizer recognizer;
    private boolean transcribing = false;
    private final Handler main = new Handler(Looper.getMainLooper());
    private MediaRecorder recorder;
    private String recId;
    private boolean recPaused = false;
    private MediaPlayer player;
    private SpeechRecognizer fileRecognizer;
    private Runnable afterMicGranted;
    private String player_id = "";
    private static final int REQ_ATT = 44;
    private static final int REQ_CAM = 45;
    private File camFile;
    // live recording: one microphone stream -> saved sound (AAC) + live words (on-device speech)
    private AudioRecord liveAr;
    private MediaCodec liveEnc;
    private MediaMuxer liveMux;
    private int liveTrack = -1;
    private boolean liveMuxStarted = false;
    private ParcelFileDescriptor livePipeRead;
    private volatile OutputStream livePipeOut;
    private SpeechRecognizer liveRec;
    private Thread liveThread;
    private volatile boolean liveRunning = false;
    private volatile boolean livePaused = false;
    private long liveSamples = 0;
    private static final int LIVE_RATE = 16000;
    private static final String HOME = "https://appassets.androidplatform.net/assets/www/index.html#today";
    private WebView web;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().setStatusBarColor(Color.parseColor("#172554"));

        final WebViewAssetLoader loader = new WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .addPathHandler("/files/", new WebViewAssetLoader.InternalStoragePathHandler(this, attDir()))
                .build();

        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setTextZoom(100);

        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return loader.shouldInterceptRequest(request.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri u = request.getUrl();
                if ("appassets.androidplatform.net".equals(u.getHost())) return false;
                try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception ignored) { }
                return true;
            }
        });
        // File picker for importing flashcards (.csv / .txt)
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> cb, FileChooserParams params) {
                if (fileCb != null) fileCb.onReceiveValue(null);
                fileCb = cb;
                Intent i = new Intent(Intent.ACTION_GET_CONTENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType("*/*");
                i.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"text/csv", "text/plain", "text/comma-separated-values", "text/tab-separated-values", "application/vnd.ms-excel", "application/octet-stream"});
                try { startActivityForResult(Intent.createChooser(i, "Choose flashcards file"), REQ_FILE); }
                catch (Exception e) { fileCb = null; return false; }
                return true;
            }
        });
        web.addJavascriptInterface(new Bridge(), "Android");
        setContentView(web);

        if (savedInstanceState != null) web.restoreState(savedInstanceState);
        else web.loadUrl(HOME);
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        web.saveState(out);
    }

    @Override
    public void onBackPressed() {
        web.evaluateJavascript("(function(){if(window.__back)return window.__back();var o=document.querySelector('.overlay');if(o){o.parentNode.innerHTML='';return 'closed';}if(location.hash&&location.hash!=='#today'){location.hash='#today';return 'home';}return 'exit';})()",
                value -> { if (value != null && value.contains("exit")) MainActivity.super.onBackPressed(); });
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_ATT) {
            if (resultCode != RESULT_OK || data == null) { tx("atterr", ""); return; }
            final ArrayList<Uri> uris = new ArrayList<>();
            ClipData clip = data.getClipData();
            if (clip != null) { for (int k = 0; k < clip.getItemCount(); k++) uris.add(clip.getItemAt(k).getUri()); }
            else if (data.getData() != null) uris.add(data.getData());
            new Thread(() -> { for (Uri u : uris) copyIn(u); }).start();
            return;
        }
        if (requestCode == REQ_CAM) {
            if (resultCode == RESULT_OK && camFile != null && camFile.exists() && camFile.length() > 0) {
                try {
                    JSONObject o = new JSONObject();
                    o.put("file", camFile.getName());
                    o.put("name", "Photo " + new java.text.SimpleDateFormat("MMM d, h:mm a", Locale.getDefault()).format(new java.util.Date()));
                    o.put("mime", "image/jpeg");
                    o.put("size", camFile.length());
                    tx("att", o.toString());
                } catch (Exception ignored) { }
            } else {
                if (camFile != null) camFile.delete();
                tx("atterr", "");
            }
            return;
        }
        if (requestCode == REQ_FILE) {
            if (fileCb != null) {
                Uri u = (resultCode == RESULT_OK && data != null) ? data.getData() : null;
                fileCb.onReceiveValue(u != null ? new Uri[]{u} : null);
                fileCb = null;
            }
            return;
        }
        if (requestCode != REQ_SPEECH) return;
        String text = "";
        if (resultCode == RESULT_OK && data != null) {
            ArrayList<String> r = data.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS);
            if (r != null && !r.isEmpty()) text = r.get(0);
        }
        String js = "window.__speech && window.__speech(" + org.json.JSONObject.quote(text) + ")";
        web.evaluateJavascript(js, null);
    }

    private void tx(String type, String text) {
        String js = "window.__tx && window.__tx(" + org.json.JSONObject.quote(type) + "," + org.json.JSONObject.quote(text == null ? "" : text) + ")";
        web.post(() -> web.evaluateJavascript(js, null));
    }

    private Intent speechIntent() {
        Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, Locale.getDefault().toLanguageTag());
        i.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
        i.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 4000L);
        i.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 4000L);
        i.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_MINIMUM_LENGTH_MILLIS, 15000L);
        return i;
    }

    /** Listens continuously: each pause gives a finished piece of text, then it starts listening again. */
    private void startListening() {
        if (!SpeechRecognizer.isRecognitionAvailable(this)) { tx("error", "Speech recognition is not available on this tablet. Install or update the Google app."); transcribing = false; return; }
        if (recognizer == null) {
            recognizer = SpeechRecognizer.createSpeechRecognizer(this);
            recognizer.setRecognitionListener(new RecognitionListener() {
                @Override public void onReadyForSpeech(Bundle b) { tx("state", "listening"); }
                @Override public void onBeginningOfSpeech() { }
                @Override public void onRmsChanged(float v) { }
                @Override public void onBufferReceived(byte[] b) { }
                @Override public void onEndOfSpeech() { }
                @Override public void onEvent(int t, Bundle b) { }
                @Override public void onPartialResults(Bundle b) {
                    ArrayList<String> r = b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                    if (r != null && !r.isEmpty()) tx("partial", r.get(0));
                }
                @Override public void onResults(Bundle b) {
                    ArrayList<String> r = b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                    if (r != null && !r.isEmpty() && r.get(0).trim().length() > 0) tx("final", r.get(0));
                    restart(150);
                }
                @Override public void onError(int e) {
                    if (e == SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS) { transcribing = false; tx("error", "Microphone permission is off. Allow it in Settings > Apps > Today > Permissions."); return; }
                    restart(e == SpeechRecognizer.ERROR_RECOGNIZER_BUSY ? 800 : 250);
                }
            });
        }
        try { recognizer.startListening(speechIntent()); } catch (Exception ex) { restart(800); }
    }

    private void restart(long delay) {
        if (!transcribing) return;
        main.postDelayed(() -> {
            if (!transcribing) return;
            try { recognizer.cancel(); } catch (Exception ignored) { }
            startListening();
        }, delay);
    }

    private void beginTranscribe() {
        transcribing = true;
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        startListening();
    }

    private void endTranscribe() {
        transcribing = false;
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (recognizer != null) {
            try { recognizer.stopListening(); recognizer.cancel(); recognizer.destroy(); } catch (Exception ignored) { }
            recognizer = null;
        }
        tx("state", "stopped");
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(requestCode, permissions, results);
        if (requestCode != REQ_MIC) return;
        if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) {
            if (afterMicGranted != null) { Runnable r = afterMicGranted; afterMicGranted = null; r.run(); } else beginTranscribe();
        } else { afterMicGranted = null; speechJs("__speech", ""); tx("error", "The app needs the microphone. Tap the mic again and choose Allow."); }
    }

    private File attDir() { File d = new File(getFilesDir(), "att"); if (!d.exists()) d.mkdirs(); return d; }

    private void copyIn(Uri uri) {
        String name = "file";
        long size = 0;
        try (Cursor c = getContentResolver().query(uri, null, null, null, null)) {
            if (c != null && c.moveToFirst()) {
                int ni = c.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                int si = c.getColumnIndex(OpenableColumns.SIZE);
                if (ni >= 0 && c.getString(ni) != null) name = c.getString(ni);
                if (si >= 0) size = c.getLong(si);
            }
        } catch (Exception ignored) { }
        String mime = getContentResolver().getType(uri);
        File dest = new File(attDir(), System.currentTimeMillis() + "_" + name.replaceAll("[^A-Za-z0-9._-]", "_"));
        try (InputStream in = getContentResolver().openInputStream(uri); OutputStream out = new FileOutputStream(dest)) {
            byte[] buf = new byte[65536];
            int n;
            long total = 0;
            while (in != null && (n = in.read(buf)) > 0) { out.write(buf, 0, n); total += n; }
            JSONObject o = new JSONObject();
            o.put("file", dest.getName());
            o.put("name", name);
            o.put("mime", mime == null ? "" : mime);
            o.put("size", total > 0 ? total : size);
            tx("att", o.toString());
        } catch (Exception e) {
            tx("atterr", "Could not add " + name);
        }
    }

    private File recDir() { File d = new File(getFilesDir(), "rec"); if (!d.exists()) d.mkdirs(); return d; }
    private File audioFile(String id) { return new File(recDir(), id.replaceAll("[^A-Za-z0-9_-]", "") + ".m4a"); }

    private void beginAudio(String id) {
        try {
            recId = id;
            recorder = new MediaRecorder();
            recorder.setAudioSource(MediaRecorder.AudioSource.MIC);
            recorder.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4);
            recorder.setAudioEncoder(MediaRecorder.AudioEncoder.AAC);
            recorder.setAudioSamplingRate(16000);
            recorder.setAudioChannels(1);
            recorder.setAudioEncodingBitRate(32000);
            recorder.setOutputFile(audioFile(id).getAbsolutePath());
            recorder.prepare();
            recorder.start();
            recPaused = false;
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            tx("astate", "recording");
        } catch (Exception e) {
            recorder = null;
            tx("aerror", "Could not start recording: " + e.getMessage());
        }
    }

    /** Turns the recording into raw 16-bit sound the speech engine can read. Returns the sample rate, or 0. */
    private int decodeToPcm(File in, File out) {
        MediaExtractor ex = new MediaExtractor();
        MediaCodec dec = null;
        int rate = 0;
        try (FileOutputStream fos = new FileOutputStream(out)) {
            ex.setDataSource(in.getAbsolutePath());
            int track = -1;
            for (int t = 0; t < ex.getTrackCount(); t++) {
                String mime = ex.getTrackFormat(t).getString(MediaFormat.KEY_MIME);
                if (mime != null && mime.startsWith("audio/")) { track = t; break; }
            }
            if (track < 0) return 0;
            ex.selectTrack(track);
            MediaFormat fmt = ex.getTrackFormat(track);
            rate = fmt.getInteger(MediaFormat.KEY_SAMPLE_RATE);
            dec = MediaCodec.createDecoderByType(fmt.getString(MediaFormat.KEY_MIME));
            dec.configure(fmt, null, null, 0);
            dec.start();
            MediaCodec.BufferInfo info = new MediaCodec.BufferInfo();
            boolean inDone = false;
            while (true) {
                if (!inDone) {
                    int ii = dec.dequeueInputBuffer(10000);
                    if (ii >= 0) {
                        ByteBuffer ib = dec.getInputBuffer(ii);
                        int n = ex.readSampleData(ib, 0);
                        if (n < 0) { dec.queueInputBuffer(ii, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM); inDone = true; }
                        else { dec.queueInputBuffer(ii, 0, n, ex.getSampleTime(), 0); ex.advance(); }
                    }
                }
                int oi = dec.dequeueOutputBuffer(info, 10000);
                if (oi == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                    MediaFormat of = dec.getOutputFormat();
                    if (of.containsKey(MediaFormat.KEY_SAMPLE_RATE)) rate = of.getInteger(MediaFormat.KEY_SAMPLE_RATE);
                } else if (oi >= 0) {
                    ByteBuffer ob = dec.getOutputBuffer(oi);
                    if (ob != null && info.size > 0) {
                        byte[] chunk = new byte[info.size];
                        ob.position(info.offset);
                        ob.get(chunk);
                        fos.write(chunk);
                    }
                    dec.releaseOutputBuffer(oi, false);
                    if ((info.flags & MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) break;
                }
            }
        } catch (Exception e) {
            rate = 0;
        } finally {
            try { if (dec != null) { dec.stop(); dec.release(); } } catch (Exception ignored) { }
            ex.release();
        }
        return rate;
    }

    private void transcribeFileNow(String id) {
        if (Build.VERSION.SDK_INT < 33 || !SpeechRecognizer.isOnDeviceRecognitionAvailable(this)) { tx("ferror", "unsupported"); return; }
        File in = audioFile(id);
        if (!in.exists()) { tx("ferror", "The sound file is missing."); return; }
        tx("fstate", "preparing");
        new Thread(() -> {
            File pcm = new File(getCacheDir(), "tx.pcm");
            int rate = decodeToPcm(in, pcm);
            if (rate <= 0) { tx("ferror", "Could not read the sound file."); return; }
            final int sampleRate = rate;
            main.post(() -> startFileRecognition(pcm, sampleRate));
        }).start();
    }

    private void startFileRecognition(File pcm, int rate) {
        try {
            if (fileRecognizer != null) { try { fileRecognizer.destroy(); } catch (Exception ignored) { } }
            fileRecognizer = SpeechRecognizer.createOnDeviceSpeechRecognizer(this);
            final ParcelFileDescriptor pfd = ParcelFileDescriptor.open(pcm, ParcelFileDescriptor.MODE_READ_ONLY);
            final Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
            i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
            i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, Locale.getDefault().toLanguageTag());
            i.putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true);
            i.putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE, pfd);
            i.putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_CHANNEL_COUNT, 1);
            i.putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_ENCODING, AudioFormat.ENCODING_PCM_16BIT);
            i.putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_SAMPLING_RATE, rate);
            i.putExtra(RecognizerIntent.EXTRA_SEGMENTED_SESSION, RecognizerIntent.EXTRA_AUDIO_SOURCE);
            fileRecognizer.setRecognitionListener(new RecognitionListener() {
                @Override public void onReadyForSpeech(Bundle b) { tx("fstate", "writing"); }
                @Override public void onBeginningOfSpeech() { }
                @Override public void onRmsChanged(float v) { }
                @Override public void onBufferReceived(byte[] b) { }
                @Override public void onEndOfSpeech() { }
                @Override public void onEvent(int t, Bundle b) { }
                @Override public void onPartialResults(Bundle b) { }
                @Override public void onSegmentResults(Bundle b) {
                    ArrayList<String> r = b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                    if (r != null && !r.isEmpty() && r.get(0).trim().length() > 0) tx("fseg", r.get(0));
                }
                @Override public void onEndOfSegmentedSession() { closeQuietly(pfd); tx("fdone", ""); }
                @Override public void onResults(Bundle b) {
                    ArrayList<String> r = b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                    if (r != null && !r.isEmpty() && r.get(0).trim().length() > 0) tx("fseg", r.get(0));
                    closeQuietly(pfd); tx("fdone", "");
                }
                @Override public void onError(int e) {
                    closeQuietly(pfd);
                    if (e == 12 || e == 13) {
                        try { fileRecognizer.triggerModelDownload(i); } catch (Exception ignored) { }
                        tx("ferror", "download");
                    } else if (e == SpeechRecognizer.ERROR_NO_MATCH || e == SpeechRecognizer.ERROR_SPEECH_TIMEOUT) {
                        tx("fdone", "");
                    } else tx("ferror", "unsupported");
                }
            });
            fileRecognizer.startListening(i);
        } catch (Exception e) {
            tx("ferror", "unsupported");
        }
    }

    private boolean canLiveWords() {
        return Build.VERSION.SDK_INT >= 33 && SpeechRecognizer.isOnDeviceRecognitionAvailable(this);
    }

    private void liveBegin(String id) {
        try {
            int min = AudioRecord.getMinBufferSize(LIVE_RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT);
            liveAr = new AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, LIVE_RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, Math.max(min, 8192) * 2);
            MediaFormat f = MediaFormat.createAudioFormat(MediaFormat.MIMETYPE_AUDIO_AAC, LIVE_RATE, 1);
            f.setInteger(MediaFormat.KEY_AAC_PROFILE, MediaCodecInfo.CodecProfileLevel.AACObjectLC);
            f.setInteger(MediaFormat.KEY_BIT_RATE, 32000);
            f.setInteger(MediaFormat.KEY_MAX_INPUT_SIZE, 16384);
            liveEnc = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_AUDIO_AAC);
            liveEnc.configure(f, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE);
            liveEnc.start();
            liveMux = new MediaMuxer(audioFile(id).getAbsolutePath(), MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4);
            liveTrack = -1;
            liveMuxStarted = false;
            liveSamples = 0;
            livePipeOut = null;
            if (canLiveWords()) {
                try {
                    ParcelFileDescriptor[] p = ParcelFileDescriptor.createPipe();
                    livePipeRead = p[0];
                    livePipeOut = new ParcelFileDescriptor.AutoCloseOutputStream(p[1]);
                    startLiveRecognizer();
                } catch (Exception e) { livePipeOut = null; tx("lerror", "unsupported"); }
            } else tx("lerror", "unsupported");
            liveAr.startRecording();
            liveRunning = true;
            livePaused = false;
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            liveThread = new Thread(this::liveLoop);
            liveThread.start();
            tx("astate", "recording");
        } catch (Exception e) {
            tx("aerror", "Could not start recording: " + e.getMessage());
            liveRunning = false;
            try { if (liveAr != null) liveAr.release(); } catch (Exception ignored) { }
            liveAr = null;
        }
    }

    private void startLiveRecognizer() {
        liveRec = SpeechRecognizer.createOnDeviceSpeechRecognizer(this);
        final Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, Locale.getDefault().toLanguageTag());
        i.putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true);
        i.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
        i.putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE, livePipeRead);
        i.putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_CHANNEL_COUNT, 1);
        i.putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_ENCODING, AudioFormat.ENCODING_PCM_16BIT);
        i.putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_SAMPLING_RATE, LIVE_RATE);
        i.putExtra(RecognizerIntent.EXTRA_SEGMENTED_SESSION, RecognizerIntent.EXTRA_AUDIO_SOURCE);
        liveRec.setRecognitionListener(new RecognitionListener() {
            @Override public void onReadyForSpeech(Bundle b) { tx("lstate", "listening"); }
            @Override public void onBeginningOfSpeech() { }
            @Override public void onRmsChanged(float v) { }
            @Override public void onBufferReceived(byte[] b) { }
            @Override public void onEndOfSpeech() { }
            @Override public void onEvent(int t, Bundle b) { }
            @Override public void onPartialResults(Bundle b) {
                ArrayList<String> r = b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                if (r != null && !r.isEmpty()) tx("partial", r.get(0));
            }
            @Override public void onSegmentResults(Bundle b) {
                ArrayList<String> r = b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                if (r != null && !r.isEmpty() && r.get(0).trim().length() > 0) tx("final", r.get(0));
            }
            @Override public void onEndOfSegmentedSession() { tx("lstate", "ended"); }
            @Override public void onResults(Bundle b) {
                ArrayList<String> r = b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                if (r != null && !r.isEmpty() && r.get(0).trim().length() > 0) tx("final", r.get(0));
            }
            @Override public void onError(int e) {
                livePipeOut = null;
                if (e == 12 || e == 13) {
                    try { liveRec.triggerModelDownload(i); } catch (Exception ignored) { }
                    tx("lerror", "download");
                } else tx("lerror", "stopped");
            }
        });
        liveRec.startListening(i);
    }

    private void liveLoop() {
        byte[] buf = new byte[3200];
        MediaCodec.BufferInfo info = new MediaCodec.BufferInfo();
        long lastLevel = 0;
        try {
            while (liveRunning) {
                int n = liveAr.read(buf, 0, buf.length);
                if (n <= 0) continue;
                long now = System.currentTimeMillis();
                if (now - lastLevel > 90) {
                    lastLevel = now;
                    double sum = 0;
                    for (int k = 0; k + 1 < n; k += 2) { short v = (short) ((buf[k] & 0xff) | (buf[k + 1] << 8)); sum += (double) v * v; }
                    double rms = Math.sqrt(sum / Math.max(1, n / 2));
                    tx("level", livePaused ? "0" : String.valueOf(Math.min(1.0, rms / 5000.0)));
                }
                if (livePaused) continue;
                encode(buf, n, info, false);
                OutputStream po = livePipeOut;
                if (po != null) { try { po.write(buf, 0, n); } catch (Exception e) { livePipeOut = null; } }
            }
            encode(buf, 0, info, true);
        } catch (Exception ignored) {
        } finally {
            try { if (liveMuxStarted) liveMux.stop(); } catch (Exception ignored) { }
            try { liveMux.release(); } catch (Exception ignored) { }
            try { liveEnc.stop(); liveEnc.release(); } catch (Exception ignored) { }
            try { liveAr.stop(); liveAr.release(); } catch (Exception ignored) { }
            try { OutputStream po = livePipeOut; livePipeOut = null; if (po != null) po.close(); } catch (Exception ignored) { }
            liveAr = null;
            main.post(() -> {
                getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                tx("astate", "stopped");
                main.postDelayed(() -> { if (liveRec != null && !liveRunning) { try { liveRec.destroy(); } catch (Exception ignored) { } liveRec = null; } }, 6000);
            });
        }
    }

    private void encode(byte[] data, int n, MediaCodec.BufferInfo info, boolean eos) {
        int off = 0;
        boolean queuedEos = false;
        int guard = 0;
        while ((off < n || (eos && !queuedEos)) && guard++ < 500) {
            int ii = liveEnc.dequeueInputBuffer(10000);
            if (ii >= 0) {
                ByteBuffer ib = liveEnc.getInputBuffer(ii);
                ib.clear();
                int len = Math.min(n - off, ib.remaining());
                if (len > 0) ib.put(data, off, len);
                long pts = liveSamples * 1000000L / LIVE_RATE;
                liveSamples += len / 2;
                off += len;
                boolean last = eos && off >= n;
                liveEnc.queueInputBuffer(ii, 0, Math.max(0, len), pts, last ? MediaCodec.BUFFER_FLAG_END_OF_STREAM : 0);
                if (last) queuedEos = true;
            }
            drain(info, false);
        }
        if (eos) drain(info, true);
    }

    private void drain(MediaCodec.BufferInfo info, boolean untilEos) {
        int idle = 0;
        while (true) {
            int oi = liveEnc.dequeueOutputBuffer(info, untilEos ? 10000 : 0);
            if (oi == MediaCodec.INFO_TRY_AGAIN_LATER) {
                if (!untilEos || ++idle > 100) break;
            } else if (oi == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                if (!liveMuxStarted) { liveTrack = liveMux.addTrack(liveEnc.getOutputFormat()); liveMux.start(); liveMuxStarted = true; }
            } else if (oi >= 0) {
                ByteBuffer ob = liveEnc.getOutputBuffer(oi);
                if ((info.flags & MediaCodec.BUFFER_FLAG_CODEC_CONFIG) != 0) info.size = 0;
                if (ob != null && info.size > 0 && liveMuxStarted) {
                    ob.position(info.offset);
                    ob.limit(info.offset + info.size);
                    liveMux.writeSampleData(liveTrack, ob, info);
                }
                liveEnc.releaseOutputBuffer(oi, false);
                if ((info.flags & MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) break;
            }
        }
    }

    private void closeQuietly(ParcelFileDescriptor p) { try { p.close(); } catch (Exception ignored) { } }

    private SpeechRecognizer quickRec;
    private void speechJs(String fn, String text) { web.evaluateJavascript("window." + fn + " && window." + fn + "(" + org.json.JSONObject.quote(text == null ? "" : text) + ")", null); }

    /** One short dictation into a field, right inside the app (no popup). Falls back to the Google voice popup. */
    private void quickListen() {
        if (!SpeechRecognizer.isRecognitionAvailable(this)) { speechPopup(); return; }
        if (quickRec != null) { try { quickRec.cancel(); quickRec.destroy(); } catch (Exception ignored) { } }
        quickRec = SpeechRecognizer.createSpeechRecognizer(this);
        final boolean[] gotText = {false};
        quickRec.setRecognitionListener(new RecognitionListener() {
            @Override public void onReadyForSpeech(Bundle b) { }
            @Override public void onBeginningOfSpeech() { }
            @Override public void onRmsChanged(float v) { }
            @Override public void onBufferReceived(byte[] b) { }
            @Override public void onEndOfSpeech() { }
            @Override public void onEvent(int t, Bundle b) { }
            @Override public void onPartialResults(Bundle b) {
                ArrayList<String> r = b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                if (r != null && !r.isEmpty() && r.get(0).length() > 0) { gotText[0] = true; speechJs("__speechPartial", r.get(0)); }
            }
            @Override public void onResults(Bundle b) {
                ArrayList<String> r = b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                speechJs("__speech", r != null && !r.isEmpty() ? r.get(0) : "");
                endQuick();
            }
            @Override public void onError(int e) {
                endQuick();
                if (e == SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS) { speechJs("__speech", ""); Toast.makeText(MainActivity.this, "Allow the microphone: Settings > Apps > Today > Permissions", Toast.LENGTH_LONG).show(); return; }
                if (e == SpeechRecognizer.ERROR_NO_MATCH || e == SpeechRecognizer.ERROR_SPEECH_TIMEOUT) { speechJs("__speech", ""); Toast.makeText(MainActivity.this, "Didn't hear anything. Tap the mic and talk.", Toast.LENGTH_SHORT).show(); return; }
                if (!gotText[0]) speechPopup(); else speechJs("__speech", "");
            }
        });
        Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, Locale.getDefault().toLanguageTag());
        i.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
        i.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 2500L);
        try { quickRec.startListening(i); } catch (Exception ex) { endQuick(); speechPopup(); }
    }
    private void endQuick() { if (quickRec != null) { try { quickRec.destroy(); } catch (Exception ignored) { } quickRec = null; } }
    private void speechPopup() {
        Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, Locale.getDefault().toLanguageTag());
        i.putExtra(RecognizerIntent.EXTRA_PROMPT, "Say it");
        try { startActivityForResult(i, REQ_SPEECH); }
        catch (Exception e) { Toast.makeText(this, "Voice typing isn't set up. Use the mic on the keyboard.", Toast.LENGTH_LONG).show(); speechJs("__speech", ""); }
    }

    private void needMic(Runnable r) {
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            afterMicGranted = r;
            requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, REQ_MIC);
        } else r.run();
    }

    @Override
    protected void onDestroy() {
        transcribing = false;
        if (recognizer != null) { try { recognizer.destroy(); } catch (Exception ignored) { } }
        super.onDestroy();
    }

    private class Bridge {
        @JavascriptInterface
        public void listen() { runOnUiThread(() -> needMic(MainActivity.this::quickListen)); }

        @JavascriptInterface
        public void stopListen() { runOnUiThread(() -> { if (quickRec != null) { try { quickRec.stopListening(); } catch (Exception ignored) { } } }); }

        /** days: comma list of 1=Sun..7=Sat (java.util.Calendar). Creates a repeating alarm in the Clock app. */
        @JavascriptInterface
        public boolean setAlarm(int hour, int minute, String message, String days) {
            Intent i = new Intent(AlarmClock.ACTION_SET_ALARM);
            i.putExtra(AlarmClock.EXTRA_HOUR, hour);
            i.putExtra(AlarmClock.EXTRA_MINUTES, minute);
            i.putExtra(AlarmClock.EXTRA_MESSAGE, message);
            i.putExtra(AlarmClock.EXTRA_SKIP_UI, true);
            ArrayList<Integer> d = new ArrayList<>();
            for (String p : days.split(",")) { try { d.add(Integer.parseInt(p.trim())); } catch (Exception ignored) { } }
            if (!d.isEmpty()) i.putExtra(AlarmClock.EXTRA_DAYS, d);
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            try { startActivity(i); return true; } catch (Exception e) { return false; }
        }

        /** Opens the phone's calendar app with the event filled in, so it can send real reminders. */
        @JavascriptInterface
        public boolean addEvent(String title, double startMs, double endMs, boolean allDay) {
            Intent i = new Intent(Intent.ACTION_INSERT)
                    .setData(CalendarContract.Events.CONTENT_URI)
                    .putExtra(CalendarContract.Events.TITLE, title)
                    .putExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME, (long) startMs)
                    .putExtra(CalendarContract.EXTRA_EVENT_END_TIME, (long) endMs)
                    .putExtra(CalendarContract.EXTRA_EVENT_ALL_DAY, allDay);
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            try { startActivity(i); return true; } catch (Exception e) { return false; }
        }

        @JavascriptInterface
        public void startTranscribe() {
            runOnUiThread(() -> {
                if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                    requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, REQ_MIC);
                } else beginTranscribe();
            });
        }

        @JavascriptInterface
        public void stopTranscribe() { runOnUiThread(MainActivity.this::endTranscribe); }

        @JavascriptInterface
        public boolean canRecordAudio() { return true; }

        @JavascriptInterface
        public boolean canLive() { return canLiveWords(); }

        @JavascriptInterface
        public void liveStart(String id) { runOnUiThread(() -> needMic(() -> liveBegin(id))); }

        @JavascriptInterface
        public void livePause() { livePaused = true; }

        @JavascriptInterface
        public void liveResume() { livePaused = false; }

        @JavascriptInterface
        public void liveStop() { liveRunning = false; }

        @JavascriptInterface
        public boolean canTranscribeFile() { return Build.VERSION.SDK_INT >= 33 && SpeechRecognizer.isOnDeviceRecognitionAvailable(MainActivity.this); }

        @JavascriptInterface
        public void audioStart(String id) { runOnUiThread(() -> needMic(() -> beginAudio(id))); }

        @JavascriptInterface
        public void audioPause() { runOnUiThread(() -> { try { if (recorder != null && !recPaused) { recorder.pause(); recPaused = true; tx("astate", "paused"); } } catch (Exception ignored) { } }); }

        @JavascriptInterface
        public void audioResume() { runOnUiThread(() -> { try { if (recorder != null && recPaused) { recorder.resume(); recPaused = false; tx("astate", "recording"); } } catch (Exception ignored) { } }); }

        @JavascriptInterface
        public void audioStop() {
            runOnUiThread(() -> {
                try { if (recorder != null) { recorder.stop(); recorder.release(); } } catch (Exception ignored) { }
                recorder = null;
                getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                tx("astate", "stopped");
            });
        }

        @JavascriptInterface
        public double audioSizeMb(String id) { File f = audioFile(id); return f.exists() ? f.length() / 1048576.0 : 0; }

        @JavascriptInterface
        public void audioDelete(String id) { File f = audioFile(id); if (f.exists()) f.delete(); }

        @JavascriptInterface
        public void play(String id, double fromMs) {
            runOnUiThread(() -> {
                try {
                    if (player == null || !id.equals(player_id)) {
                        if (player != null) player.release();
                        player = new MediaPlayer();
                        player.setDataSource(audioFile(id).getAbsolutePath());
                        player.prepare();
                        player_id = id;
                        player.setOnCompletionListener(mp -> tx("pdone", ""));
                    }
                    if (fromMs >= 0) player.seekTo((int) fromMs);
                    player.start();
                } catch (Exception e) { tx("perror", "Can't play this recording."); }
            });
        }

        @JavascriptInterface
        public void pausePlay() { runOnUiThread(() -> { try { if (player != null && player.isPlaying()) player.pause(); } catch (Exception ignored) { } }); }

        @JavascriptInterface
        public String playState() {
            try { if (player == null) return "0,0,0"; return player.getCurrentPosition() + "," + player.getDuration() + "," + (player.isPlaying() ? 1 : 0); }
            catch (Exception e) { return "0,0,0"; }
        }

        @JavascriptInterface
        public void transcribeFile(String id) { runOnUiThread(() -> transcribeFileNow(id)); }

        @JavascriptInterface
        public void pickAttachment() {
            runOnUiThread(() -> {
                Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType("*/*");
                i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                try { startActivityForResult(i, REQ_ATT); } catch (Exception e) { tx("atterr", "No file picker found."); }
            });
        }

        @JavascriptInterface
        public void takePhoto() {
            runOnUiThread(() -> {
                try {
                    camFile = new File(attDir(), System.currentTimeMillis() + "_photo.jpg");
                    Uri u = FileProvider.getUriForFile(MainActivity.this, getPackageName() + ".files", camFile);
                    Intent i = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
                    i.putExtra(MediaStore.EXTRA_OUTPUT, u);
                    i.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    startActivityForResult(i, REQ_CAM);
                } catch (Exception e) { tx("atterr", "No camera app found."); }
            });
        }

        @JavascriptInterface
        public void openAttachment(String file, String mime) {
            runOnUiThread(() -> {
                try {
                    File f = new File(attDir(), file);
                    Uri u = FileProvider.getUriForFile(MainActivity.this, getPackageName() + ".files", f);
                    Intent v = new Intent(Intent.ACTION_VIEW);
                    v.setDataAndType(u, (mime == null || mime.isEmpty()) ? "*/*" : mime);
                    v.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    Intent ch = Intent.createChooser(v, "Open with");
                    ch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(ch);
                } catch (Exception e) { Toast.makeText(MainActivity.this, "No app can open this file", Toast.LENGTH_SHORT).show(); }
            });
        }

        @JavascriptInterface
        public void shareAttachment(String file, String mime) {
            runOnUiThread(() -> {
                try {
                    File f = new File(attDir(), file);
                    Uri u = FileProvider.getUriForFile(MainActivity.this, getPackageName() + ".files", f);
                    Intent v = new Intent(Intent.ACTION_SEND);
                    v.setType((mime == null || mime.isEmpty()) ? "*/*" : mime);
                    v.putExtra(Intent.EXTRA_STREAM, u);
                    v.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    Intent ch = Intent.createChooser(v, "Share");
                    ch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(ch);
                } catch (Exception ignored) { }
            });
        }

        @JavascriptInterface
        public void deleteAttachment(String file) { File f = new File(attDir(), file); if (f.exists()) f.delete(); }

        /** Opens an AI app (Claude, Gemini, ChatGPT) with the text ready to send. Falls back to the share menu. */
        @JavascriptInterface
        public void shareText(String pkg, String text) {
            runOnUiThread(() -> {
                Intent i = new Intent(Intent.ACTION_SEND);
                i.setType("text/plain");
                i.putExtra(Intent.EXTRA_TEXT, text);
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                try {
                    if (pkg != null && !pkg.isEmpty()) { Intent p = new Intent(i); p.setPackage(pkg); startActivity(p); return; }
                } catch (Exception ignored) { }
                try { Intent ch = Intent.createChooser(i, "Open with"); ch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK); startActivity(ch); }
                catch (Exception e) { Toast.makeText(MainActivity.this, "Copied. Paste it into the AI app.", Toast.LENGTH_LONG).show(); }
            });
        }

        @JavascriptInterface
        public String version() {
            try { return getPackageManager().getPackageInfo(getPackageName(), 0).versionName; } catch (Exception e) { return ""; }
        }

        @JavascriptInterface
        public boolean isApp() { return true; }
    }
}

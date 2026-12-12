package org.cldos.yandexmusic95;

import android.app.Activity;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.media.MediaMetadata;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.os.Build;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import javax.net.ssl.HttpsURLConnection;
import org.json.JSONObject;

final class PlayerMedia {
    interface Command { void send(String action, double time); }
    private static final String CHANNEL = "playback";
    private static final String ACTION = "org.cldos.yandexmusic95.MEDIA";
    private final Activity activity;
    private final Command command;
    private final MediaSession session;
    private final NotificationManager notifications;
    private final PendingIntent showPlayer;
    private final ExecutorService artworkLoader = Executors.newSingleThreadExecutor();
    private Future<?> artworkRequest;
    private String artworkUrl = "";
    private Bitmap artwork;
    private JSONObject currentState;
    private boolean closed;
    private String notificationKey = "";
    private final BroadcastReceiver receiver = new BroadcastReceiver() {
        @Override public void onReceive(Context context, Intent intent) {
            if (ACTION.equals(intent.getAction())) command.send(intent.getStringExtra("action"), 0);
        }
    };

    PlayerMedia(Activity activity, Command command) {
        this.activity = activity;
        this.command = command;
        notifications = activity.getSystemService(NotificationManager.class);
        if (Build.VERSION.SDK_INT >= 26) {
            notifications.createNotificationChannel(new NotificationChannel(CHANNEL, "Playback", NotificationManager.IMPORTANCE_LOW));
        }
        IntentFilter filter = new IntentFilter(ACTION);
        if (Build.VERSION.SDK_INT >= 33) activity.registerReceiver(receiver, filter, Context.RECEIVER_NOT_EXPORTED);
        else activity.registerReceiver(receiver, filter, activity.getPackageName() + ".MEDIA_CONTROL", null);
        showPlayer = PendingIntent.getActivity(activity, 0,
            new Intent(activity, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
            PendingIntent.FLAG_IMMUTABLE);
        session = new MediaSession(activity, "YandexMusic95");
        session.setSessionActivity(showPlayer);
        session.setCallback(new MediaSession.Callback() {
            @Override public void onPlay() { command.send("play", 0); }
            @Override public void onPause() { command.send("pause", 0); }
            @Override public void onSkipToPrevious() { command.send("previous", 0); }
            @Override public void onSkipToNext() { command.send("next", 0); }
            @Override public void onSeekTo(long position) { command.send("seek", position / 1000.0); }
        });
    }

    void update(JSONObject state) {
        currentState = state;
        String cover = state == null || state.isNull("cover") || state.optString("title").isEmpty()
            ? "" : state.optString("cover");
        if (!cover.equals(artworkUrl)) {
            artworkUrl = cover;
            artwork = null;
            notificationKey = "";
            if (artworkRequest != null) artworkRequest.cancel(true);
            if (!cover.isEmpty()) artworkRequest = artworkLoader.submit(() -> {
                Bitmap image = loadArtwork(cover);
                if (image == null || Thread.currentThread().isInterrupted()) return;
                activity.runOnUiThread(() -> {
                    if (closed || !cover.equals(artworkUrl)) return;
                    artwork = image;
                    notificationKey = "";
                    update(currentState);
                });
            });
        }
        if (state == null || state.optString("title").isEmpty()) {
            session.setActive(false);
            session.setMetadata(null);
            notifications.cancel(95);
            notificationKey = "";
            return;
        }
        String title = state.optString("title");
        String artist = state.optString("artist");
        String album = state.optString("album");
        boolean playing = state.optBoolean("playing");
        boolean previous = state.optBoolean("previous");
        boolean next = state.optBoolean("next");
        long duration = Math.max(0, Math.round(state.optDouble("duration", 0) * 1000));
        long position = Math.max(0, Math.min(duration, Math.round(state.optDouble("position", 0) * 1000)));
        long actions = PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE | PlaybackState.ACTION_PLAY_PAUSE;
        if (previous) actions |= PlaybackState.ACTION_SKIP_TO_PREVIOUS;
        if (next) actions |= PlaybackState.ACTION_SKIP_TO_NEXT;
        if (duration > 0) actions |= PlaybackState.ACTION_SEEK_TO;
        session.setPlaybackState(new PlaybackState.Builder().setActions(actions)
            .setState(playing ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED, position, playing ? 1 : 0).build());
        String key = title + "\n" + artist + "\n" + album + "\n" + duration + playing + previous + next;
        if (key.equals(notificationKey)) return;
        notificationKey = key;
        MediaMetadata.Builder metadata = new MediaMetadata.Builder()
            .putString(MediaMetadata.METADATA_KEY_TITLE, title)
            .putString(MediaMetadata.METADATA_KEY_ARTIST, artist)
            .putString(MediaMetadata.METADATA_KEY_ALBUM, album)
            .putLong(MediaMetadata.METADATA_KEY_DURATION, duration);
        if (artwork != null) metadata.putBitmap(MediaMetadata.METADATA_KEY_ART, artwork)
            .putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART, artwork);
        session.setMetadata(metadata.build());
        session.setActive(true);
        Notification.Builder builder = Build.VERSION.SDK_INT >= 26
            ? new Notification.Builder(activity, CHANNEL) : new Notification.Builder(activity);
        Notification.MediaStyle style = new Notification.MediaStyle().setMediaSession(session.getSessionToken());
        int size = 1 + (previous ? 1 : 0) + (next ? 1 : 0);
        int[] compact = new int[size];
        for (int i = 0; i < size; i++) compact[i] = i;
        style.setShowActionsInCompactView(compact);
        builder.setSmallIcon(R.drawable.yandex_icon).setContentTitle(title).setContentText(artist)
            .setContentIntent(showPlayer).setOnlyAlertOnce(true).setVisibility(Notification.VISIBILITY_PUBLIC).setStyle(style);
        if (artwork != null) builder.setLargeIcon(artwork);
        if (previous) builder.addAction(action(android.R.drawable.ic_media_previous, "Previous", "previous"));
        builder.addAction(action(playing ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play,
            playing ? "Pause" : "Play", playing ? "pause" : "play"));
        if (next) builder.addAction(action(android.R.drawable.ic_media_next, "Next", "next"));
        notifications.notify(95, builder.build());
    }

    private static Bitmap loadArtwork(String address) {
        HttpsURLConnection connection = null;
        try {
            URI url = URI.create(address);
            String host = url.getHost();
            if (!"https".equals(url.getScheme()) || host == null || url.getUserInfo() != null
                || (url.getPort() != -1 && url.getPort() != 443)) return null;
            switch (host) {
                case "avatars.yandex.net":
                case "avatars.mds.yandex.net":
                case "music-avatars.music.yandex.net":
                    break;
                case "raw.githubusercontent.com":
                    if (!url.getPath().matches("/fcensor-data/FkCensorData(?:_[0-9]{2})?/refs/heads/main/covers/[0-9]{1,20}\\.(?:jpg|jpeg|png|webp)")) return null;
                    break;
                default:
                    return null;
            }
            connection = (HttpsURLConnection) url.toURL().openConnection();
            connection.setInstanceFollowRedirects(false);
            connection.setConnectTimeout(5000);
            connection.setReadTimeout(5000);
            if (connection.getResponseCode() != 200) return null;
            int limit = 2 * 1024 * 1024;
            try (InputStream input = connection.getInputStream(); ByteArrayOutputStream output = new ByteArrayOutputStream()) {
                byte[] buffer = new byte[8192];
                int count;
                while ((count = input.read(buffer)) != -1) {
                    if (Thread.currentThread().isInterrupted() || output.size() + count > limit) return null;
                    output.write(buffer, 0, count);
                }
                byte[] data = output.toByteArray();
                BitmapFactory.Options options = new BitmapFactory.Options();
                options.inJustDecodeBounds = true;
                BitmapFactory.decodeByteArray(data, 0, data.length, options);
                if (options.outWidth <= 0 || options.outHeight <= 0) return null;
                int largestSide = Math.max(options.outWidth, options.outHeight);
                options.inSampleSize = 1;
                while (largestSide / options.inSampleSize > 512) options.inSampleSize *= 2;
                options.inJustDecodeBounds = false;
                return BitmapFactory.decodeByteArray(data, 0, data.length, options);
            }
        } catch (IOException | IllegalArgumentException ignored) {
            return null;
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    private Notification.Action action(int icon, String label, String action) {
        Intent intent = new Intent(ACTION).setPackage(activity.getPackageName()).putExtra("action", action);
        PendingIntent pending = PendingIntent.getBroadcast(activity, action.hashCode(), intent, PendingIntent.FLAG_IMMUTABLE);
        return new Notification.Action.Builder(icon, label, pending).build();
    }

    void close() {
        closed = true;
        artworkLoader.shutdownNow();
        notifications.cancel(95);
        session.release();
        activity.unregisterReceiver(receiver);
    }
}

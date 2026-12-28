// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Carson McRae
/**
 * Purpose: Keep private narration controllable through Android media and notification surfaces.
 * Scope: Passage counts, transport controls, audio focus and headphone disconnects.
 * Does NOT belong: Book metadata, manuscript text, file paths or any network communication.
 */

package com.ttsnative.reader;

import android.app.*;
import android.content.*;
import android.content.pm.ServiceInfo;
import android.media.*;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.os.Build;
import android.os.Bundle;

final class PlaybackControls {
    static final AudioAttributes SPEECH = new AudioAttributes.Builder()
        .setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build();
    private static final String CHANNEL = "narration";
    private static final int STOP_ICON = android.R.drawable.ic_menu_close_clear_cancel;
    private final PlaybackService player;
    private final PlaybackLink link;
    private final AudioManager audio;
    private MediaSession media;
    private AudioFocusRequest focus;
    private AudioManager.OnAudioFocusChangeListener focusListener;
    private boolean registered;

    PlaybackControls(PlaybackService player, PlaybackLink link) {
        this.player = player;
        this.link = link;
        audio = player.getSystemService(AudioManager.class);
    }

    private final BroadcastReceiver unplugged = new BroadcastReceiver() {
        @Override public void onReceive(Context context, Intent intent) {
            if (AudioManager.ACTION_AUDIO_BECOMING_NOISY.equals(intent.getAction())) link.control("pause");
        }
    };

    void begin() {
        NotificationManager notices = player.getSystemService(NotificationManager.class);
        notices.createNotificationChannel(new NotificationChannel(
                CHANNEL, "Narration", NotificationManager.IMPORTANCE_LOW));
        media = new MediaSession(player, "TTSNative");
        media.setSessionActivity(openReader());
        media.setPlaybackToLocal(SPEECH);
        media.setCallback(new MediaSession.Callback() {
            @Override public void onPause() { link.control("pause"); }
            @Override public void onPlay() { link.control("resume"); }
            @Override public void onStop() { link.control("stop"); }
            @Override public void onSkipToNext() { link.control("next"); }
            @Override public void onSkipToPrevious() { link.control("previous"); }
            @Override public void onCustomAction(String action, Bundle extras) {
                if ("stop".equals(action)) onStop();
            }
        });
        media.setActive(true);
        publish();
        IntentFilter filter = new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY);
        if (Build.VERSION.SDK_INT >= 33)
            player.registerReceiver(unplugged, filter, Context.RECEIVER_NOT_EXPORTED);
        else player.registerReceiver(unplugged, filter);
        registered = true;
    }

    boolean focused() { return focus != null; }

    void focus() {
        if (focus != null) return;
        AudioManager.OnAudioFocusChangeListener listener = new AudioManager.OnAudioFocusChangeListener() {
            @Override public void onAudioFocusChange(int change) {
                if (change < 0 && focusListener == this)
                    link.control("pause");
            }
        };
        AudioFocusRequest request = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
            .setAudioAttributes(SPEECH).setWillPauseWhenDucked(true)
            .setOnAudioFocusChangeListener(listener).build();
        if (audio.requestAudioFocus(request) != AudioManager.AUDIOFOCUS_REQUEST_GRANTED)
            throw new IllegalStateException();
        focus = request;
        focusListener = listener;
    }

    void abandon() {
        AudioFocusRequest request = focus;
        focus = null;
        focusListener = null;
        if (request != null) audio.abandonAudioFocusRequest(request);
    }

    private PendingIntent openReader() {
        Intent show = new Intent(player, ReaderActivity.class)
            .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(player, 0, show, PendingIntent.FLAG_IMMUTABLE);
    }

    private Notification.Action button(String action, int icon, String name) {
        Intent intent = new Intent(player, PlaybackService.class).setAction(action).setIdentifier(link.key);
        PendingIntent command = PendingIntent.getService(player, 0, intent, PendingIntent.FLAG_IMMUTABLE);
        return new Notification.Action.Builder(android.graphics.drawable.Icon.createWithResource(player, icon),
            name, command).build();
    }

    void publish() {
        SpeechQueue queue = link.queue;
        boolean paused = queue.paused();
        String progress = "Passage " + (queue.index() + 1) + " of " + queue.count();
        media.setMetadata(new MediaMetadata.Builder()
            .putString(MediaMetadata.METADATA_KEY_TITLE, "TTSNative")
            .putString(MediaMetadata.METADATA_KEY_ARTIST, progress).build());
        int state = paused ? PlaybackState.STATE_PAUSED
            : queue.started() ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_BUFFERING;
        media.setPlaybackState(new PlaybackState.Builder()
            .setState(state, PlaybackState.PLAYBACK_POSITION_UNKNOWN, paused ? 0 : queue.rate)
            .setActions(PlaybackState.ACTION_SKIP_TO_PREVIOUS | PlaybackState.ACTION_SKIP_TO_NEXT
                | PlaybackState.ACTION_PLAY_PAUSE | PlaybackState.ACTION_STOP
                | (paused ? PlaybackState.ACTION_PLAY : PlaybackState.ACTION_PAUSE))
            // Android 13+ derives system controls from PlaybackState, not notification actions.
            .addCustomAction("stop", "Stop", STOP_ICON).build());
        Notification.Builder builder = new Notification.Builder(player, CHANNEL)
            .setSmallIcon(android.R.drawable.ic_media_play).setContentTitle("TTSNative")
            .setContentText(progress).setContentIntent(openReader()).setShowWhen(false)
            .setOnlyAlertOnce(true).setOngoing(true).setCategory(Notification.CATEGORY_TRANSPORT)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .addAction(button("previous", android.R.drawable.ic_media_previous, "Previous"))
            .addAction(paused ? button("resume", android.R.drawable.ic_media_play, "Resume")
                : button("pause", android.R.drawable.ic_media_pause, "Pause"))
            .addAction(button("next", android.R.drawable.ic_media_next, "Next"))
            .addAction(button("stop", STOP_ICON, "Stop"))
            .setStyle(new Notification.MediaStyle().setMediaSession(media.getSessionToken())
                .setShowActionsInCompactView(0, 1, 2));
        if (Build.VERSION.SDK_INT >= 31)
            builder.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE);
        player.startForeground(1, builder.build(), ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
    }

    void close() {
        PlaybackService.safely(this::abandon);
        if (registered) PlaybackService.safely(() -> player.unregisterReceiver(unplugged));
        if (media != null) {
            PlaybackService.safely(() -> media.setActive(false));
            PlaybackService.safely(media::release);
        }
    }
}

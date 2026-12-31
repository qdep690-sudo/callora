'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { Room, RoomEvent, Track } from 'livekit-client';
import {
  AlertTriangle,
  Coins,
  Mic,
  MicOff,
  PhoneOff,
  Star,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
  Wifi,
} from 'lucide-react';
import { apiFetch, formatDuration } from '@/lib/api';
import { useAuth } from '@/components/providers';

export default function VideoCallRoomPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { user, socket, toast, refreshUser } = useAuth();

  const [call, setCall] = useState<any>(null);
  const [status, setStatus] = useState<string>('LOADING');
  const [remainingCoins, setRemainingCoins] = useState<number>(0);
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);
  const [lowBalance, setLowBalance] = useState(false);
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const [speakerOn, setSpeakerOn] = useState(true);
  const [providerLabel, setProviderLabel] = useState<string>('Preparing media...');
  const [reviewOpen, setReviewOpen] = useState(false);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [reviewDone, setReviewDone] = useState(false);
  const [error, setError] = useState('');

  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const livekitRoomRef = useRef<Room | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const connectedOnceRef = useRef(false);

  const isCaller = call && user && call.userId === user.id;

  const loadCall = useCallback(async () => {
    try {
      const data = await apiFetch(`/calls/${id}`);
      setCall(data);
      setStatus(data.status);
      setRemainingCoins(data.callerBalanceCoins ?? 0);
      if (data.connectedAt) {
        const secs = Math.max(0, Math.floor((Date.now() - new Date(data.connectedAt).getTime()) / 1000));
        setElapsedSeconds(secs);
      }
      if (data.status === 'COMPLETED' || data.status === 'ENDED_INSUFFICIENT_BALANCE') {
        if (data.userId === user?.id && !data.review) setReviewOpen(true);
      }
    } catch (e: any) {
      setError(e.message);
    }
  }, [id, user?.id]);

  useEffect(() => {
    if (user) loadCall();
  }, [user, loadCall]);

  // Elapsed UI timer (display only; backend controls authoritative billing!)
  useEffect(() => {
    if (status !== 'ACTIVE') return;
    const t = setInterval(() => setElapsedSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [status]);

  // Cleanup media on unmount
  useEffect(() => {
    return () => {
      livekitRoomRef.current?.disconnect();
      pcRef.current?.close();
      localStreamRef.current?.getTracks().forEach((tr) => tr.stop());
    };
  }, []);

  // Join Socket.IO room for billing ticks, status updates & WebRTC signaling
  useEffect(() => {
    if (!socket || !id) return;
    socket.emit('call:join_room', { callId: id });

    const onAccepted = () => {
      loadCall();
    };
    const onRejected = () => {
      setStatus('REJECTED');
      toast({ title: 'Call declined by creator', message: 'No coins were charged.', variant: 'warning' });
    };
    const onConnected = (payload: any) => {
      setStatus('ACTIVE');
      if (typeof payload.remainingBalance === 'number') setRemainingCoins(payload.remainingBalance);
    };
    const onBillingTick = (payload: any) => {
      if (typeof payload.remainingBalance === 'number') setRemainingCoins(payload.remainingBalance);
      if (payload.lowBalance) setLowBalance(true);
      refreshUser();
    };
    const onEnded = (payload: any) => {
      setStatus(payload.status || 'COMPLETED');
      livekitRoomRef.current?.disconnect();
      pcRef.current?.close();
      localStreamRef.current?.getTracks().forEach((tr) => tr.stop());
      refreshUser();
      if (isCaller) setReviewOpen(true);
    };

    socket.on('call:accepted', onAccepted);
    socket.on('call:rejected', onRejected);
    socket.on('call:connected', onConnected);
    socket.on('call:billing_tick', onBillingTick);
    socket.on('call:ended', onEnded);

    return () => {
      socket.emit('call:leave_room', { callId: id });
      socket.off('call:accepted', onAccepted);
      socket.off('call:rejected', onRejected);
      socket.off('call:connected', onConnected);
      socket.off('call:billing_tick', onBillingTick);
      socket.off('call:ended', onEnded);
    };
  }, [socket, id, loadCall, toast, refreshUser, isCaller]);

  // Connect video media once call is ACCEPTED or ACTIVE
  useEffect(() => {
    if (!call || connectedOnceRef.current) return;
    if (status !== 'ACCEPTED' && status !== 'ACTIVE') return;
    connectedOnceRef.current = true;

    const connectMedia = async () => {
      const creds = call.credentials;
      if (creds?.provider === 'livekit' && creds.url && creds.token) {
        try {
          setProviderLabel('LiveKit WebRTC');
          const room = new Room();
          livekitRoomRef.current = room;
          room.on(RoomEvent.TrackSubscribed, (track) => {
            if (track.kind === Track.Kind.Video && remoteVideoRef.current) {
              track.attach(remoteVideoRef.current);
            } else if (track.kind === Track.Kind.Audio) {
              track.attach();
            }
          });
          await room.connect(creds.url, creds.token);
          await room.localParticipant.enableCameraAndMicrophone();
          const camPub = room.localParticipant.getTrackPublication(Track.Source.Camera);
          if (camPub?.videoTrack && localVideoRef.current) {
            camPub.videoTrack.attach(localVideoRef.current);
          }
          await apiFetch(`/calls/${call.id}/connected`, { method: 'POST' });
          setStatus('ACTIVE');
          return;
        } catch (err) {
          console.warn('LiveKit connection failed, falling back to browser WebRTC preview:', err);
        }
      }

      // Direct WebRTC fallback via Socket.IO signaling (works locally without LiveKit infra)
      setProviderLabel('WebRTC Direct');
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
        localStreamRef.current = stream;
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = stream;
        }

        const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
        pcRef.current = pc;
        stream.getTracks().forEach((tr) => pc.addTrack(tr, stream));
        pc.ontrack = (ev) => {
          if (remoteVideoRef.current && ev.streams[0]) {
            remoteVideoRef.current.srcObject = ev.streams[0];
          }
        };
        pc.onicecandidate = (ev) => {
          if (ev.candidate && socket) {
            socket.emit('webrtc:signal', { callId: call.id, type: 'ice-candidate', payload: ev.candidate });
          }
        };

        if (socket) {
          socket.emit('call:join_room', { callId: call.id });
          const pendingIce: RTCIceCandidateInit[] = [];
          const sendOffer = async () => {
            if (pc.signalingState === 'closed') return;
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            socket.emit('webrtc:signal', { callId: call.id, type: 'offer', payload: offer });
          };

          socket.on('webrtc:signal', async (msg: any) => {
            try {
              if (msg.type === 'ready' && isCaller) {
                await sendOffer();
              } else if (msg.type === 'offer') {
                await pc.setRemoteDescription(new RTCSessionDescription(msg.payload));
                while (pendingIce.length) {
                  const cand = pendingIce.shift()!;
                  await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
                }
                const answer = await pc.createAnswer();
                await pc.setLocalDescription(answer);
                socket.emit('webrtc:signal', { callId: call.id, type: 'answer', payload: answer });
              } else if (msg.type === 'answer') {
                if (pc.signalingState !== 'stable') {
                  await pc.setRemoteDescription(new RTCSessionDescription(msg.payload));
                  while (pendingIce.length) {
                    const cand = pendingIce.shift()!;
                    await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
                  }
                }
              } else if (msg.type === 'ice-candidate' && msg.payload) {
                if (pc.remoteDescription) {
                  await pc.addIceCandidate(new RTCIceCandidate(msg.payload)).catch(() => {});
                } else {
                  pendingIce.push(msg.payload);
                }
              }
            } catch (err) {
              console.warn('WebRTC signaling error:', err);
            }
          });

          if (isCaller) {
            setTimeout(() => sendOffer().catch(() => {}), 300);
          } else {
            socket.emit('webrtc:signal', { callId: call.id, type: 'ready' });
            setTimeout(() => socket.emit('webrtc:signal', { callId: call.id, type: 'ready' }), 1200);
          }
        }
      } catch {
        setProviderLabel('Audio/Preview Unavailable');
      }

      try {
        const conn = await apiFetch(`/calls/${call.id}/connected`, { method: 'POST' });
        setStatus(conn.status || 'ACTIVE');
        if (typeof conn.balanceCoins === 'number') setRemainingCoins(conn.balanceCoins);
      } catch (e: any) {
        toast({ title: 'Connection sync error', message: e.message, variant: 'error' });
      }
    };

    connectMedia();
  }, [call, status, socket, isCaller, toast]);

  const toggleMic = () => {
    const next = !micOn;
    setMicOn(next);
    livekitRoomRef.current?.localParticipant.setMicrophoneEnabled(next);
    localStreamRef.current?.getAudioTracks().forEach((t) => (t.enabled = next));
  };

  const toggleCam = () => {
    const next = !camOn;
    setCamOn(next);
    livekitRoomRef.current?.localParticipant.setCameraEnabled(next);
    localStreamRef.current?.getVideoTracks().forEach((t) => (t.enabled = next));
  };

  const handleEndCall = async () => {
    try {
      if (status === 'RINGING' || status === 'REQUESTED') {
        await apiFetch(`/calls/${id}/cancel`, { method: 'POST' });
        router.push('/explore');
        return;
      }
      await apiFetch(`/calls/${id}/end`, { method: 'POST' });
      await loadCall();
      await refreshUser();
      if (isCaller) setReviewOpen(true);
    } catch (e: any) {
      toast({ title: 'Error ending call', message: e.message, variant: 'error' });
    }
  };

  const submitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/reviews', {
        method: 'POST',
        body: JSON.stringify({ callId: id, rating, comment }),
      });
      setReviewDone(true);
      toast({ title: 'Thank you for reviewing!', variant: 'success' });
      setTimeout(() => router.push('/calls'), 1000);
    } catch (err: any) {
      toast({ title: 'Review error', message: err.message, variant: 'error' });
    }
  };

  if (error) {
    return (
      <div className="mx-auto max-w-md px-4 py-20 text-center">
        <p className="text-xl font-bold">Call unavailable</p>
        <p className="text-sm text-[rgb(var(--fg-muted))] mt-2">{error}</p>
        <Link href="/explore" className="btn-primary mt-6">Back to Marketplace</Link>
      </div>
    );
  }

  const peerName = isCaller
    ? call?.influencer?.profile?.stageName || call?.influencer?.username
    : call?.user?.profile?.fullName || 'Caller';
  const peerAvatar = isCaller ? call?.influencer?.profile?.avatarUrl : call?.user?.profile?.avatarUrl;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950 text-white flex flex-col">
      {/* Top Status Bar */}
      <div className="flex items-center justify-between px-4 sm:px-6 py-3 bg-black/40 backdrop-blur border-b border-white/10">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5 text-xs font-semibold">
            <span className={`h-2.5 w-2.5 rounded-full ${status === 'ACTIVE' ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400 animate-pulse'}`} />
            <span>{status === 'ACTIVE' ? formatDuration(elapsedSeconds) : status}</span>
          </div>
          <span className="hidden sm:inline-flex items-center gap-1 text-xs text-slate-300 bg-white/10 px-2.5 py-1 rounded-full">
            <Wifi className="h-3.5 w-3.5 text-emerald-400" /> {providerLabel}
          </span>
        </div>

        <div className="flex items-center gap-2 sm:gap-3 text-xs">
          {call && (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 border border-amber-500/40 px-3 py-1 font-bold text-amber-300">
              <Coins className="h-3.5 w-3.5" /> {call.agreedCoinsPerMinute} coins/min
            </span>
          )}
          {isCaller && (
            <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-3 py-1 font-semibold">
              Balance: <b className="text-emerald-400">{remainingCoins}</b>
            </span>
          )}
        </div>
      </div>

      {lowBalance && status === 'ACTIVE' && (
        <div className="bg-amber-500/90 text-slate-950 text-xs font-bold py-2 px-4 flex items-center justify-center gap-2">
          <AlertTriangle className="h-4 w-4" /> Low coin balance! Only {remainingCoins} coins remaining.
        </div>
      )}

      {/* Main Video Stage */}
      <div className="flex-1 relative overflow-hidden flex items-center justify-center bg-gradient-to-br from-slate-900 via-indigo-950/60 to-slate-950">
        <video
          ref={remoteVideoRef}
          autoPlay
          playsInline
          muted={!speakerOn}
          className="h-full w-full object-cover"
        />

        {/* Overlay avatar while waiting or no remote stream yet */}
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
          {status !== 'ACTIVE' && (
            <div className="text-center p-6 bg-black/40 backdrop-blur-md rounded-3xl border border-white/10">
              <img
                src={peerAvatar || `https://ui-avatars.com/api/?name=${encodeURIComponent(peerName || 'Creator')}&background=6366f1&color=fff&size=200`}
                alt={peerName || ''}
                className="mx-auto h-24 w-24 rounded-full object-cover ring-4 ring-indigo-500/40"
              />
              <h2 className="mt-4 text-xl font-bold">{peerName}</h2>
              <p className="text-xs text-slate-300 mt-1">
                {status === 'RINGING'
                  ? 'Ringing creator... No coins are charged until connected.'
                  : status === 'REJECTED'
                  ? 'Creator declined the call.'
                  : status === 'ENDED_INSUFFICIENT_BALANCE'
                  ? 'Call ended — coin balance exhausted.'
                  : status === 'COMPLETED'
                  ? 'Call completed.'
                  : 'Connecting secure video room...'}
              </p>
              {(status === 'REJECTED' || status === 'CANCELLED' || status === 'COMPLETED' || status === 'ENDED_INSUFFICIENT_BALANCE') && (
                <Link href="/explore" className="btn-primary mt-5 pointer-events-auto">
                  Return to Star Call
                </Link>
              )}
            </div>
          )}
        </div>

        {/* Local Self-View PiP */}
        <div className="absolute bottom-4 right-4 w-36 sm:w-52 aspect-video rounded-2xl overflow-hidden bg-slate-900 border-2 border-white/20 shadow-2xl">
          <video ref={localVideoRef} autoPlay playsInline muted className="h-full w-full object-cover scale-x-[-1]" />
          {!camOn && (
            <div className="absolute inset-0 bg-slate-900 flex items-center justify-center text-xs text-slate-400">
              Camera Off
            </div>
          )}
          <span className="absolute bottom-1.5 left-2 text-[10px] font-semibold bg-black/50 px-1.5 py-0.5 rounded">You</span>
        </div>
      </div>

      {/* Controls Bar */}
      <div className="py-5 px-4 bg-black/60 backdrop-blur border-t border-white/10 flex items-center justify-center gap-3 sm:gap-5">
        <button
          onClick={toggleMic}
          className={`flex h-12 w-12 items-center justify-center rounded-full transition ${
            micOn ? 'bg-white/15 hover:bg-white/25' : 'bg-rose-600'
          }`}
          title={micOn ? 'Mute' : 'Unmute'}
        >
          {micOn ? <Mic className="h-5 w-5" /> : <MicOff className="h-5 w-5" />}
        </button>

        <button
          onClick={toggleCam}
          className={`flex h-12 w-12 items-center justify-center rounded-full transition ${
            camOn ? 'bg-white/15 hover:bg-white/25' : 'bg-rose-600'
          }`}
          title={camOn ? 'Turn off camera' : 'Turn on camera'}
        >
          {camOn ? <Video className="h-5 w-5" /> : <VideoOff className="h-5 w-5" />}
        </button>

        <button
          onClick={() => setSpeakerOn((s) => !s)}
          className="flex h-12 w-12 items-center justify-center rounded-full bg-white/15 hover:bg-white/25 transition"
          title={speakerOn ? 'Mute speaker' : 'Unmute speaker'}
        >
          {speakerOn ? <Volume2 className="h-5 w-5" /> : <VolumeX className="h-5 w-5" />}
        </button>

        <button
          onClick={handleEndCall}
          className="flex h-12 px-6 items-center justify-center gap-2 rounded-full bg-rose-600 hover:bg-rose-500 font-semibold text-sm transition"
        >
          <PhoneOff className="h-5 w-5" /> End Call
        </button>
      </div>

      {/* Post-Call Rating & Review Modal */}
      {reviewOpen && !reviewDone && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-4 text-[rgb(var(--fg))]">
          <form onSubmit={submitReview} className="card w-full max-w-sm p-6 shadow-2xl">
            <h3 className="text-xl font-bold">Rate your call with {peerName}</h3>
            <p className="text-xs text-[rgb(var(--fg-muted))] mt-1">
              Duration: {formatDuration(elapsedSeconds)} · Coins used: {call?.totalCoinsCharged ?? 0}
            </p>
            <div className="mt-5 flex justify-center gap-2">
              {[1, 2, 3, 4, 5].map((s) => (
                <button key={s} type="button" onClick={() => setRating(s)} className="p-1">
                  <Star className={`h-8 w-8 transition ${s <= rating ? 'fill-amber-400 text-amber-400 scale-110' : 'text-slate-500'}`} />
                </button>
              ))}
            </div>
            <textarea
              rows={3}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Share how the conversation went..."
              className="input-field mt-4"
            />
            <div className="mt-5 grid grid-cols-2 gap-3">
              <button type="button" onClick={() => router.push('/calls')} className="btn-secondary">
                Skip
              </button>
              <button type="submit" className="btn-primary">Submit Review</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

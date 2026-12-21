"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { sounds, startRing, stopRing } from "./sounds";
import type { RtcPeerState, RtcSignal, ServerMessage } from "@repo/common";
import type { RoomSocket } from "./roomSocket";

export interface RemotePeer extends RtcPeerState {
  stream: MediaStream | null;
  connection: RTCPeerConnectionState;
}

function iceServers(): RTCIceServer[] {
  const servers: RTCIceServer[] = [{ urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] }];
  const turn = process.env.NEXT_PUBLIC_TURN_URL;
  if (turn) {
    servers.push({
      urls: turn.split(","),
      username: process.env.NEXT_PUBLIC_TURN_USERNAME,
      credential: process.env.NEXT_PUBLIC_TURN_CREDENTIAL,
    });
  }
  return servers;
}

interface PeerConn {
  pc: RTCPeerConnection;
  pending: RTCIceCandidateInit[];
  stream: MediaStream;
}

/**
 * Mesh video call over the room socket. The person who joins sends offers to
 * everyone already in the call, so offers never collide. Every connection has
 * one audio and one video transceiver from the start; muting, turning the
 * camera off and screen sharing swap tracks without renegotiating.
 */
export function useCall(socket: RoomSocket | null, roomId: string, onError?: (msg: string) => void) {
  const [inCall, setInCall] = useState(false);
  const [joining, setJoining] = useState(false);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [audio, setAudio] = useState(true);
  const [video, setVideo] = useState(true);
  const [screen, setScreen] = useState(false);
  const [peers, setPeers] = useState<Map<string, RemotePeer>>(new Map());
  /** Who started a call we are not in yet; drives the ringtone and the "is calling" banner. */
  const [incoming, setIncoming] = useState<string | null>(null);
  /** Everyone in this room's call, tracked even while we are not in it. */
  const inRoomCall = useRef(new Map<string, string>());

  const conns = useRef(new Map<string, PeerConn>());
  const local = useRef<MediaStream | null>(null);
  const camTrack = useRef<MediaStreamTrack | null>(null);
  const screenTrack = useRef<MediaStreamTrack | null>(null);
  const inCallRef = useRef(false);
  const stateRef = useRef({ audio: true, video: true, screen: false });
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  const updatePeer = useCallback((connId: string, patch: Partial<RemotePeer>) => {
    setPeers((prev) => {
      const next = new Map(prev);
      const cur = next.get(connId);
      if (!cur && !patch.connId) return prev;
      next.set(connId, { ...(cur ?? ({ stream: null, connection: "new", audio: true, video: true, screen: false } as RemotePeer)), ...patch } as RemotePeer);
      return next;
    });
  }, []);

  const removePeer = useCallback((connId: string) => {
    const c = conns.current.get(connId);
    if (c) {
      c.pc.onicecandidate = null;
      c.pc.ontrack = null;
      c.pc.onconnectionstatechange = null;
      c.pc.close();
      conns.current.delete(connId);
    }
    setPeers((prev) => {
      if (!prev.has(connId)) return prev;
      const next = new Map(prev);
      next.delete(connId);
      return next;
    });
  }, []);

  const signal = useCallback(
    (to: string, s: RtcSignal) => socket?.send({ type: "rtc:signal", roomId, to, signal: s }),
    [socket, roomId],
  );

  const currentVideoTrack = () => screenTrack.current ?? camTrack.current;

  const createConn = useCallback(
    (connId: string, initiator: boolean): PeerConn => {
      const existing = conns.current.get(connId);
      if (existing) return existing;
      const pc = new RTCPeerConnection({ iceServers: iceServers() });
      const stream = new MediaStream();
      const conn: PeerConn = { pc, pending: [], stream };
      conns.current.set(connId, conn);

      if (initiator) {
        const audioTrack = local.current?.getAudioTracks()[0] ?? null;
        pc.addTransceiver(audioTrack ?? "audio", { direction: "sendrecv", streams: local.current ? [local.current] : [] });
        pc.addTransceiver(currentVideoTrack() ?? "video", { direction: "sendrecv", streams: local.current ? [local.current] : [] });
      }

      pc.onicecandidate = (e) => {
        if (e.candidate)
          signal(connId, {
            candidate: {
              candidate: e.candidate.candidate,
              sdpMid: e.candidate.sdpMid,
              sdpMLineIndex: e.candidate.sdpMLineIndex,
              usernameFragment: e.candidate.usernameFragment,
            },
          });
      };
      pc.ontrack = (e) => {
        if (!stream.getTracks().includes(e.track)) stream.addTrack(e.track);
        e.track.onunmute = () => updatePeer(connId, { stream: new MediaStream(stream.getTracks()) });
        updatePeer(connId, { stream: new MediaStream(stream.getTracks()) });
      };
      pc.onconnectionstatechange = () => {
        updatePeer(connId, { connection: pc.connectionState });
        if (pc.connectionState === "failed") pc.restartIce();
      };
      return conn;
    },
    [signal, updatePeer],
  );

  /** After an offer arrives, attach our tracks to the transceivers it created. */
  const attachLocalTracks = useCallback((pc: RTCPeerConnection) => {
    for (const t of pc.getTransceivers()) {
      const kind = t.receiver.track?.kind;
      const video = screenTrack.current ?? camTrack.current;
      const track = kind === "audio" ? local.current?.getAudioTracks()[0] ?? null : kind === "video" ? video : null;
      t.direction = "sendrecv";
      void t.sender.replaceTrack(track);
      if (local.current) t.sender.setStreams?.(local.current);
    }
  }, []);

  const handleSignal = useCallback(
    async (from: string, s: RtcSignal) => {
      if (!inCallRef.current) return;
      const conn = conns.current.get(from) ?? createConn(from, false);
      const { pc } = conn;
      try {
        if (s.sdp) {
          await pc.setRemoteDescription(s.sdp);
          if (s.sdp.type === "offer") {
            attachLocalTracks(pc);
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            signal(from, { sdp: { type: "answer", sdp: answer.sdp ?? "" } });
          }
          for (const c of conn.pending.splice(0)) await pc.addIceCandidate(c).catch(() => {});
        } else if (s.candidate) {
          if (pc.remoteDescription) await pc.addIceCandidate(s.candidate).catch(() => {});
          else conn.pending.push(s.candidate);
        }
      } catch (err) {
        console.error("WebRTC signalling failed", err);
      }
    },
    [createConn, signal, attachLocalTracks],
  );

  const callPeer = useCallback(
    async (peer: RtcPeerState) => {
      updatePeer(peer.connId, { ...peer, stream: null, connection: "new" });
      const { pc } = createConn(peer.connId, true);
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      signal(peer.connId, { sdp: { type: "offer", sdp: offer.sdp ?? "" } });
    },
    [createConn, signal, updatePeer],
  );

  const sendState = useCallback(() => {
    const s = stateRef.current;
    socket?.send({ type: "rtc:state", roomId, audio: s.audio, video: s.video, screen: s.screen });
  }, [socket, roomId]);

  const cleanup = useCallback(() => {
    for (const id of [...conns.current.keys()]) removePeer(id);
    local.current?.getTracks().forEach((t) => t.stop());
    screenTrack.current?.stop();
    local.current = null;
    camTrack.current = null;
    screenTrack.current = null;
    inCallRef.current = false;
    setLocalStream(null);
    setInCall(false);
    setScreen(false);
    setPeers(new Map());
  }, [removePeer]);

  const join = useCallback(async () => {
    if (!socket || inCallRef.current || joining) return;
    setJoining(true);
    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
        video: { width: { ideal: 640 }, height: { ideal: 360 }, frameRate: { ideal: 24 } },
      });
    } catch {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        onErrorRef.current?.("Camera unavailable, joined with audio only");
      } catch {
        onErrorRef.current?.("No camera or microphone access, joined to watch and listen");
        stream = new MediaStream();
      }
    }
    local.current = stream;
    camTrack.current = stream.getVideoTracks()[0] ?? null;
    stateRef.current = { audio: stream.getAudioTracks().length > 0, video: !!camTrack.current, screen: false };
    setAudio(stateRef.current.audio);
    setVideo(stateRef.current.video);
    setLocalStream(stream);
    inCallRef.current = true;
    setInCall(true);
    setJoining(false);
    socket.send({ type: "rtc:join", roomId });
    sendState();
    stopRing();
    setIncoming(null);
    sounds.callJoin();
  }, [socket, roomId, joining, sendState]);

  const leave = useCallback(() => {
    if (!inCallRef.current) return;
    socket?.send({ type: "rtc:leave", roomId });
    cleanup();
    sounds.callEnd();
  }, [socket, roomId, cleanup]);

  const dismissIncoming = useCallback(() => {
    stopRing();
    setIncoming(null);
  }, []);

  useEffect(() => () => stopRing(), []);

  const toggleAudio = useCallback(() => {
    const track = local.current?.getAudioTracks()[0];
    if (!track) return onErrorRef.current?.("No microphone available");
    track.enabled = !track.enabled;
    stateRef.current.audio = track.enabled;
    setAudio(track.enabled);
    sendState();
  }, [sendState]);

  const toggleVideo = useCallback(() => {
    const track = camTrack.current;
    if (!track) return onErrorRef.current?.("No camera available");
    track.enabled = !track.enabled;
    stateRef.current.video = track.enabled;
    setVideo(track.enabled);
    sendState();
  }, [sendState]);

  const setVideoTrackEverywhere = (track: MediaStreamTrack | null) => {
    for (const { pc } of conns.current.values()) {
      const sender = pc.getTransceivers().find((t) => t.receiver.track?.kind === "video")?.sender;
      void sender?.replaceTrack(track);
    }
  };

  const stopScreen = useCallback(() => {
    screenTrack.current?.stop();
    screenTrack.current = null;
    setVideoTrackEverywhere(camTrack.current);
    stateRef.current.screen = false;
    setScreen(false);
    if (local.current) setLocalStream(new MediaStream(local.current.getTracks()));
    sendState();
  }, [sendState]);

  const toggleScreen = useCallback(async () => {
    if (screenTrack.current) return stopScreen();
    try {
      const display = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 15 }, audio: false });
      const track = display.getVideoTracks()[0];
      if (!track) return;
      screenTrack.current = track;
      track.onended = () => stopScreen();
      setVideoTrackEverywhere(track);
      stateRef.current.screen = true;
      setScreen(true);
      sendState();
    } catch {
      /* user cancelled */
    }
  }, [sendState, stopScreen]);

  // Socket events.
  useEffect(() => {
    if (!socket) return;
    return socket.on((msg: ServerMessage) => {
      switch (msg.type) {
        case "rtc:peers":
          for (const p of msg.peers) inRoomCall.current.set(p.connId, p.username);
          msg.peers.forEach((p) => void callPeer(p).catch((e) => console.error("call failed", e)));
          break;
        case "rtc:peer-joined": {
          const callWasEmpty = inRoomCall.current.size === 0;
          inRoomCall.current.set(msg.peer.connId, msg.peer.username);
          if (inCallRef.current) {
            updatePeer(msg.peer.connId, { ...msg.peer, stream: null, connection: "new" });
            sounds.peerJoin();
          } else if (callWasEmpty) {
            // Someone started a call in this room: ring.
            setIncoming(msg.peer.username);
            startRing();
          }
          break;
        }
        case "rtc:peer-left":
          inRoomCall.current.delete(msg.connId);
          if (inCallRef.current) sounds.peerLeave();
          removePeer(msg.connId);
          if (inRoomCall.current.size === 0) {
            stopRing();
            setIncoming(null);
          }
          break;
        case "rtc:signal":
          void handleSignal(msg.from, msg.signal);
          break;
        case "rtc:state":
          if (inCallRef.current) updatePeer(msg.peer.connId, msg.peer);
          break;
        case "joined":
          // A reconnect drops our call membership on the server.
          if (inCallRef.current) {
            cleanup();
            onErrorRef.current?.("Connection dropped, please rejoin the call");
          }
          break;
        case "error":
          if (msg.code === "call_full") cleanup();
          break;
      }
    });
  }, [socket, callPeer, handleSignal, removePeer, updatePeer, cleanup]);

  // Leave cleanly when the page goes away.
  useEffect(() => () => cleanup(), [cleanup]);

  return { inCall, joining, localStream, audio, video, screen, peers, incoming, dismissIncoming, join, leave, toggleAudio, toggleVideo, toggleScreen };
}

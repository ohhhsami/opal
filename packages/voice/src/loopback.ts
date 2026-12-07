// Sound made in the page reaches the speakers through a WebRTC call to itself. Chrome's echo cancelling knows what a
// call plays; it may not know what Web Audio plays. So a toned GPT-Live voice still never reaches the microphone
// as the user talking. Until the call is up, and wherever there is no WebRTC, the sound goes straight out.

export type Speaker = { close(): void };

export function speakThroughCall(context: AudioContext, from: AudioNode): Speaker {
  from.connect(context.destination);
  const Peer = (globalThis as { RTCPeerConnection?: typeof RTCPeerConnection }).RTCPeerConnection;
  if (!Peer || typeof context.createMediaStreamDestination !== "function") return { close: () => from.disconnect() };
  const sink = context.createMediaStreamDestination();
  from.connect(sink);
  const send = new Peer(), take = new Peer();
  const audio = new Audio();
  audio.autoplay = true;
  let closed = false;
  let direct = true;
  send.onicecandidate = (e) => { if (e.candidate) void take.addIceCandidate(e.candidate).catch(() => undefined); };
  take.onicecandidate = (e) => { if (e.candidate) void send.addIceCandidate(e.candidate).catch(() => undefined); };
  take.ontrack = (e) => {
    if (closed) return;
    audio.srcObject = e.streams[0] ?? new MediaStream([e.track]);
    void audio.play().then(() => {
      if (closed || !direct) return;
      direct = false;
      from.disconnect(context.destination);
    }, () => undefined);
  };
  for (const track of sink.stream.getAudioTracks()) send.addTrack(track, sink.stream);
  void (async () => {
    const offer = await send.createOffer();
    await send.setLocalDescription(offer);
    await take.setRemoteDescription(offer);
    const answer = await take.createAnswer();
    await take.setLocalDescription(answer);
    await send.setRemoteDescription(answer);
  })().catch(() => undefined);
  return {
    close() {
      closed = true;
      send.close();
      take.close();
      audio.pause();
      audio.srcObject = null;
      try { from.disconnect(); } catch { /* already apart */ }
    },
  };
}

export async function transcribe(req, env, fetchImpl) {
  const key = env.OPENAI_API_KEY || ((env.ICARUS_AI_BASE_URL || 'https://api.openai.com/v1').startsWith('https://api.openai.com/') && env.ICARUS_AI_API_KEY);
  const fail = (status, message) => Object.assign(new Error(message), {status});
  if (!key) throw fail(503,'openai_transcription_unconfigured');
  if (req.headers['content-type'] !== 'audio/wav') throw fail(415,'wav_required');
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 640044) throw fail(413,'recording_too_long');
    chunks.push(chunk);
  }
  const audio = Buffer.concat(chunks);
  if (audio.length <= 44 || audio.toString('ascii',0,4) !== 'RIFF' || audio.toString('ascii',8,12) !== 'WAVE') throw fail(400,'invalid_wav');
  const form = new FormData();
  form.set('model','gpt-transcribe');
  form.set('file',new Blob([audio],{type:'audio/wav'}),'command.wav');
  const response = await fetchImpl('https://api.openai.com/v1/audio/transcriptions',{
    method:'POST', headers:{authorization:'Bearer '+key}, body:form, signal:AbortSignal.timeout(20000)
  });
  if (!response.ok) throw fail(502,'transcription_unavailable');
  const {text} = await response.json();
  if (typeof text !== 'string' || !text.trim()) throw fail(422,'no_speech');
  const transcript = text.trim();
  // Never discard trailing corrections or cancellation instructions.
  if (transcript.length > 1000) throw fail(422,'transcript_too_long');
  return {text:transcript};
}

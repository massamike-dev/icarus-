import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {transcribe} from './transcription.js';

function recording() {
  const audio=Buffer.alloc(80);
  audio.write('RIFF'); audio.write('WAVE',8);
  return Object.assign(Readable.from([audio]),{headers:{'content-type':'audio/wav'}});
}
test('authenticated route adapter sends a short command clip and returns only its transcript',async()=>{
  const result=await transcribe(recording(),{OPENAI_API_KEY:'test'},async(url,request)=>{
    assert.equal(url,'https://api.openai.com/v1/audio/transcriptions');
    assert.equal(request.body.get('model'),'gpt-transcribe');
    assert.equal(request.body.get('file').size,80);
    return Response.json({text:' I need to leave in ten minutes. '});
  });
  assert.deepEqual(result,{text:'I need to leave in ten minutes.'});
});
test('unconfigured speech cannot appear successful',async()=>{
  await assert.rejects(transcribe(recording(),{}),{status:503});
});

test('oversized transcripts are rejected rather than silently losing trailing instructions',async()=>{
  const text='a'.repeat(1000)+' cancel that request';
  let requests=0;
  await assert.rejects(transcribe(recording(),{OPENAI_API_KEY:'test'},async()=>{
    requests++;return Response.json({text});
  }),{status:422,message:'transcript_too_long'});
  assert.equal(requests,1);
});

test('transcript length boundary preserves all accepted text after trimming',async()=>{
  for(const text of ['a'.repeat(999),'a'.repeat(1000),'  '+'a'.repeat(1000)+'  ']){
    const result=await transcribe(recording(),{OPENAI_API_KEY:'test'},async()=>Response.json({text}));
    assert.deepEqual(result,{text:text.trim()});
  }
});

test('empty and non-string provider transcripts remain no-speech failures',async()=>{
  for(const text of ['', ' \n ',null,123,[],{}]){
    await assert.rejects(transcribe(recording(),{OPENAI_API_KEY:'test'},async()=>Response.json({text})),{status:422,message:'no_speech'});
  }
});

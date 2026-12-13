import assert from 'node:assert/strict';
import test from 'node:test';
import { createPagePhotoUrlLoader } from '../lib/report-photo-urls.ts';

test('report photos are signed in one batch without downloading image bytes', async () => {
  const { load: loadReportPhotoUrls } = createPagePhotoUrlLoader();
  const calls=[];
  const storage = {createSignedUrls:async (paths,seconds) => {
    calls.push({paths,seconds});
    return {data:paths.map(path=>({path,signedUrl:`https://storage.test/${path}`,error:null})),error:null};
  }};
  const photos=await loadReportPhotoUrls(storage,['a.jpg','b.jpg','a.jpg'],[],1000);
  assert.deepEqual(calls,[{paths:['a.jpg','b.jpg'],seconds:3600}]);
  assert.equal(photos.get('a.jpg').url,'https://storage.test/a.jpg');
});
test('existing photos stay stable even after URL expiry; only new photos are signed',async () => {
  const { load: loadReportPhotoUrls } = createPagePhotoUrlLoader();
  let requested;
  const storage={createSignedUrls:async paths=>{requested=paths;return {data:[],error:null};}};
  const previous=[{photo_path:'cached',photo_url:'https://cached',photo_url_expires_at:100000},
    {photo_path:'expired',photo_url:'https://expired',photo_url_expires_at:1000}];
  const photos=await loadReportPhotoUrls(storage,['cached','expired','new'],previous,2000);
  assert.deepEqual(requested,['new']);
  assert.equal(photos.get('expired').url,'https://expired');
  assert.equal(photos.get('cached').url,'https://cached');
});
test('failed or unauthorized photo URLs do not prevent report metadata from rendering',async () => {
  const { load: loadReportPhotoUrls } = createPagePhotoUrlLoader();
  assert.equal((await loadReportPhotoUrls({createSignedUrls:async()=>({data:null,error:new Error('offline')})},['a'])).size,0);
  const photos=await loadReportPhotoUrls({createSignedUrls:async()=>({data:[{path:'a',signedUrl:null,error:'denied'}],error:null})},['a']);
  assert.equal(photos.size,0);
});

test('polling and concurrent feed loads reuse URLs until page reload or account change', async () => {
  const loader = createPagePhotoUrlLoader();
  const calls = [];
  const storage = { createSignedUrls: async paths => {
    calls.push(paths);
    return { data: paths.map(path => ({ path, signedUrl: `https://storage.test/${path}?v=${calls.length}`, error: null })), error: null };
  } };
  const [first, concurrent] = await Promise.all([
    loader.load(storage, ['a', 'b'], [], 0),
    loader.load(storage, ['b', 'c'], [], 0),
  ]);
  assert.deepEqual(calls, [['a', 'b'], ['c']]);
  assert.equal(first.get('b').url, concurrent.get('b').url);
  const polled = await loader.load(storage, ['a', 'b'], [], 7200_000);
  assert.equal(polled.get('a').url, first.get('a').url);
  assert.equal(calls.length, 2);
  loader.clear();
  const reloaded = await loader.load(storage, ['a']);
  assert.notEqual(reloaded.get('a').url, first.get('a').url);
  assert.equal(calls.length, 3);
});

test('failed signing can retry and uploaded avatars replace their cached URL', async () => {
  const loader = createPagePhotoUrlLoader();
  const failed = await loader.load({ createSignedUrls: async () => { throw new Error('offline'); } }, ['avatar']);
  assert.equal(failed.size, 0);
  const storage = { createSignedUrls: async () => ({ data: [{ path: 'avatar', signedUrl: 'https://old', error: null }], error: null }) };
  assert.equal((await loader.load(storage, ['avatar'])).get('avatar').url, 'https://old');
  loader.set('avatar', 'https://uploaded');
  assert.equal((await loader.load(storage, ['avatar'])).get('avatar').url, 'https://uploaded');
});

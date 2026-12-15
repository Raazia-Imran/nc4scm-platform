import {createClient} from '@sanity/client';
import {createHash} from 'node:crypto';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';

const token = process.env.SANITY_CONTENT_WRITE_TOKEN;
assert(token, 'The existing Sanity content secret is missing.');
const client = createClient({
  projectId: 'dxinqb51', dataset: 'production', apiVersion: '2024-01-01',
  useCdn: false, perspective: 'raw', token, maxRetries: 0,
});
const ids = ['event-gcgc-2027', 'news-gcgc-2027-announcement'];
const start = '2027-04-16T00:00:00+05:00';
const end = '2027-04-17T23:59:59+05:00';
const filename = 'gcgc-2027-poster-april.webp';
const poster = await readFile(new URL('./' + filename, import.meta.url));
const posterHash = createHash('sha1').update(poster).digest('hex');
const image = {
  _type: 'image',
  asset: {_type: 'reference', _ref: 'image-' + posterHash + '-1080x1920-webp'},
  alt: 'GCGC 2027 conference poster. 16–17 April 2027, Karachi, Pakistan.',
};

const [event, news, eventDraft, newsDraft] = await client.getDocuments([
  ...ids, ...ids.map((id) => 'drafts.' + id),
]);
assert(event?._type === 'event' && event.slug?.current === 'gcgc-2027'
  && news?._type === 'news', 'Expected conference records not found.');
assert(!eventDraft && !newsDraft, 'Review existing conference drafts before publishing.');
const latest = image.asset._ref;
const previous = 'image-86c698e50debfde27ae279c64437cd0abf0e12dd-1080x1920-webp';
if ([event, news].every((doc) => doc.coverImage?.asset?._ref === latest)) {
  console.log('The corrected poster is already published.');
  process.exit(0);
}
for (const doc of [event, news]) {
  assert.equal(doc.coverImage?.asset?._ref, previous, 'Review unexpected poster before replacing it.');
}
assert.equal(event.eventDateTime, '2027-05-01T00:00:00+05:00');
assert.equal(event.endDateTime, '2027-05-02T23:59:59+05:00');
const replaceDate = text => text.replaceAll('1–2 May', '16–17 April');
const eventSet = {coverImage: image, eventDateTime: start, endDateTime: end, dateOnly: true, description: replaceDate(event.description)};
const newsSet = {coverImage: image, headline: replaceDate(news.headline), excerpt: replaceDate(news.excerpt),
  body: news.body.map(block => block.children ? {...block, children: block.children.map(span =>
    typeof span.text === 'string' ? {...span, text: replaceDate(span.text)} : span)} : block)};
const backup = new URL('./backups/', import.meta.url);
await mkdir(backup, {recursive: true});
await writeFile(new URL('gcgc-april-poster-before.json', backup), JSON.stringify([event, news], null, 2));
const asset = await client.assets.upload('image', poster, {filename, contentType: 'image/webp'});
assert.equal(asset._id, latest);
await client.transaction()
  .patch(event._id, (patch) => patch.ifRevisionId(event._rev).set(eventSet))
  .patch(news._id, (patch) => patch.ifRevisionId(news._rev).set(newsSet))
  .commit({visibility: 'sync'});
const saved = await client.getDocuments(ids);
for (const [i, patch] of [eventSet, newsSet].entries()) for (const [key, val] of Object.entries(patch)) assert.deepEqual(saved[i][key], val);
console.log('Verified the corrected poster on both Sanity records.');

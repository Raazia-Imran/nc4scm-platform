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
const start = '2027-05-01T00:00:00+05:00';
const end = '2027-05-02T23:59:59+05:00';
const filename = 'gcgc-2027-poster-1-2-may.webp';
const poster = await readFile(new URL('./' + filename, import.meta.url));
const posterHash = createHash('sha1').update(poster).digest('hex');
const image = {
  _type: 'image',
  asset: {_type: 'reference', _ref: 'image-' + posterHash + '-1152x2048-webp'},
  alt: 'GCGC 2027 conference poster. 1–2 May 2027, Karachi, Pakistan.',
};
const dates = [
  ['15 September 2026', '30 September 2026'],
  ['1 January 2027', '16 January 2027'],
  ['15 January 2027', '30 January 2027'],
  ['30 January 2027', '14 February 2027'],
  ['15 February 2027', '2 March 2027'],
  ['25 February 2027', '12 March 2027'],
  ['1 March 2027', '16 March 2027'],
];
const replacements = new Map([...dates, ['16–17 April', '1–2 May']]);
const oldDates = new RegExp([...replacements.keys()].join('|'), 'g');
const rewrite = (text) => text.replace(oldDates, (date) => replacements.get(date));
const [event, news, eventDraft, newsDraft] = await client.getDocuments([
  ...ids, ...ids.map((id) => 'drafts.' + id),
]);
assert(event?._type === 'event' && event.slug?.current === 'gcgc-2027'
  && news?._type === 'news', 'The expected conference records were not found.');
assert(!eventDraft && !newsDraft, 'Conference drafts exist. Review in Studio before publishing.');
const eventPatch = {
  eventDateTime: start, endDateTime: end, dateOnly: true,
  description: rewrite(event.description), coverImage: image,
};
const newsPatch = {
  headline: rewrite(news.headline), excerpt: rewrite(news.excerpt), coverImage: image,
  body: news.body.map((block) => block.children ? {
    ...block, children: block.children.map((span) => typeof span.text === 'string'
      ? {...span, text: rewrite(span.text)} : span),
  } : block),
};
function verify(records) {
  [eventPatch, newsPatch].forEach((patch, index) => {
    for (const [key, value] of Object.entries(patch)) {
      assert.deepEqual(records[index][key], value, 'Field did not match: ' + key);
    }
  });
}
if (event.eventDateTime === start && event.endDateTime === end
    && event.coverImage?.asset?._ref === image.asset._ref
    && news.coverImage?.asset?._ref === image.asset._ref) {
  verify([event, news]);
  console.log('The May schedule and corrected poster are already published.');
  process.exit(0);
}
assert.equal(event.eventDateTime, '2027-04-16T00:00:00+05:00');
assert.equal(event.endDateTime, '2027-04-17T23:59:59+05:00');
const newsBody = JSON.stringify(news.body);
for (const old of replacements.keys()) {
  assert(event.description.includes(old) && newsBody.includes(old),
    'The existing schedule changed. Review the published content in Studio.');
}
const backupDir = new URL('./backups/', import.meta.url);
await mkdir(backupDir, {recursive: true});
await writeFile(new URL('gcgc-may-2027-before.json', backupDir),
  JSON.stringify([event, news], null, 2));
const asset = await client.assets.upload('image', poster, {filename, contentType: 'image/webp'});
assert.equal(asset._id, image.asset._ref, 'The uploaded poster differs from the supplied asset.');
await client.transaction()
  .patch(event._id, (patch) => patch.ifRevisionId(event._rev).set(eventPatch))
  .patch(news._id, (patch) => patch.ifRevisionId(news._rev).set(newsPatch))
  .commit({visibility: 'sync'});
verify(await client.getDocuments(ids));
console.log('Verified published May dates, proposed deadlines, and corrected poster on both records.');

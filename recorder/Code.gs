/**
 * IgoeScan — testimonial recorder endpoint
 * ----------------------------------------------------------------------
 * Receives a recording from the recorder page, saves the video to a Drive
 * folder, appends a row to a log sheet, and emails Jeff a link.
 *
 * SETUP (once):
 *   1. In Google Drive, create a folder called "Jeff Igoe Testimonials".
 *      Open it and copy the folder id from the URL (the part after /folders/).
 *   2. Create a Google Sheet called "Jeff Igoe testimonial log".
 *      Copy its id from the URL (between /d/ and /edit).
 *   3. Paste both ids below.
 *   4. Deploy > New deployment > type "Web app"
 *        Execute as:  Me
 *        Who has access:  Anyone
 *      Copy the /exec URL it gives you into config.js on the site.
 *
 * Re-deploying an EXISTING deployment keeps the same URL. Only a brand new
 * deployment changes it — that's the one case you touch config.js again.
 */

const FOLDER_ID = 'PASTE_DRIVE_FOLDER_ID_HERE';
const SHEET_ID  = 'PASTE_SHEET_ID_HERE';
const NOTIFY    = 'jeff.igoe@chealthconnections.com';

function doPost(e) {
  try {
    const d = JSON.parse(e.postData.contents);

    if (!d.video) return json({ ok: false, error: 'no video in the request' });
    if (d.release !== 'agreed') return json({ ok: false, error: 'release was not agreed' });

    const who   = (d.name || 'unknown').replace(/[^\w .-]/g, '').trim() || 'unknown';
    const stamp = Utilities.formatDate(new Date(), 'America/Denver', 'yyyy-MM-dd HHmm');
    const ext   = (d.ext || 'webm').replace(/[^a-z0-9]/gi, '');
    const mime  = (d.mime || 'video/webm').split(';')[0];

    const bytes = Utilities.base64Decode(d.video);
    const blob  = Utilities.newBlob(bytes, mime, `${who} — ${stamp}.${ext}`);

    const file = DriveApp.getFolderById(FOLDER_ID).createFile(blob);
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    const url = file.getUrl();

    SpreadsheetApp.openById(SHEET_ID).getSheets()[0].appendRow([
      new Date(),
      d.name || '', d.title || '', d.practice || '', d.email || '',
      d.seconds || '', Math.round(bytes.length / 1024) + ' KB',
      d.release || '', url
    ]);

    MailApp.sendEmail({
      to: NOTIFY,
      subject: `New testimonial — ${d.name || 'someone'}${d.practice ? ' (' + d.practice + ')' : ''}`,
      body:
        `${d.name || 'Someone'} just recorded a testimonial.\n\n` +
        `Title:     ${d.title || '—'}\n` +
        `Practice:  ${d.practice || '—'}\n` +
        `Email:     ${d.email || '—'}\n` +
        `Length:    ${d.seconds || '?'} seconds\n` +
        `Release:   ${d.release}\n\n` +
        `Watch it:  ${url}\n`
    });

    return json({ ok: true });

  } catch (err) {
    // Log it so a failed upload is diagnosable instead of silent.
    try {
      MailApp.sendEmail(NOTIFY, 'Testimonial upload FAILED', String(err && err.stack || err));
    } catch (_) {}
    return json({ ok: false, error: String(err && err.message || err) });
  }
}

function doGet() {
  return json({ ok: true, note: 'IgoeScan testimonial endpoint is live. POST recordings here.' });
}

function json(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

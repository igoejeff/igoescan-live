IgoeScan — testimonial recorder
================================

WHAT IT IS
  A one-page site you send to someone. They hit record, talk into their phone
  or laptop camera, tick the release box, and press send. The video lands in
  your Drive folder, gets logged to a sheet, and emails you a link.

  No app, no login, no file transfer. It stops itself at three minutes.

FILES
  index.html    the recorder
  config.js     one line to edit — your Apps Script URL
  release.pdf   the full release the tick-box links to
  _redirects    makes /record work as a clean URL
  Code.gs       paste this into Google Apps Script (setup steps in its header)

SETUP, ONCE
  1. Drive folder "Jeff Igoe Testimonials"      -> copy its id
  2. Sheet "Jeff Igoe testimonial log"          -> copy its id
  3. script.google.com -> new project -> paste Code.gs -> fill both ids
  4. Deploy > New deployment > Web app
       Execute as: Me      Who has access: Anyone
  5. Paste the /exec URL into config.js
  6. Drag this folder onto Netlify

  Test it on yourself before sending it to anyone. Record five seconds, send,
  and confirm the file lands in Drive and the email arrives.

THE RELEASE
  release.pdf is still the Saara-era wording. Replace it before this goes to
  anyone — it names the wrong company.

WHAT IT ASKS THEM
  Six prompts, on screen the whole time, no timer pressure:
    How long have you known Jeff, and how did you meet?
    What was going on in your practice when you started working together?
    What is Jeff actually like to work with?
    What makes him different from other marketing people you have dealt with?
    Is there a moment or a result that stands out?
    Who would you tell to work with him?

  These are reverse-engineered from the six testimonials that already exist —
  every strong one answered some version of these, and the "what makes him
  different" question is what produced the best material of all.

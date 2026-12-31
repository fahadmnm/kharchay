# Kharchay

A personal money book for Android. It opens offline, and saves your entries to a Google Sheet in your own Google Drive. You connect each phone once. There is no Google sign-in in the app.

**Never upload `Kharchay data.xlsx`, your phone key or your web app link here.** This repository is public. The app's code is safe to share; your records are not in it.

## 1. Put the app on GitHub

1. Unzip the app files.
2. On github.com, make a new **public** repository called `kharchay`.
3. Choose **Add file > Upload files**, select all the unzipped files, and commit. They all go in the main folder.
4. Open **Settings > Pages**. Under **Branch**, choose `main` and `/ (root)`, then save.
5. After a few minutes the app opens at `https://YOUR-USERNAME.github.io/kharchay/`.

## 2. Prepare the Google Sheet

Use a computer for this part. The Google Sheets phone app has no Apps Script menu.

1. Upload `Kharchay data.xlsx` to Google Drive and open it.
2. Choose **File > Save as Google Sheets**. Work in the new copy from now on. You can delete the `.xlsx` from Drive.
3. In the new Sheet, choose **Extensions > Apps Script**.
4. Delete what is there, paste everything from `Code.gs`, and press **Save**.
5. Go back to the Sheet and reload the page. After a few seconds a **Kharchay** menu appears.
6. Choose **Kharchay > Show phone key**. The first time, Google asks for permission. It may warn that the app is not verified, because you made it yourself: choose **Advanced**, then continue. Then choose **Show phone key** again and copy the key.
7. In the Apps Script tab, choose **Deploy > New deployment**. Press the gear and pick **Web app**. Set:
   - **Execute as:** Me
   - **Who has access:** Anyone
8. Press **Deploy** and copy the **Web app URL**. It ends in `/exec`.

"Anyone" lets your phone reach the script without signing in to Google. The script answers only when the phone key is right, and it can open only this one Sheet. Do not share the Sheet itself with anyone you do not want to see your records.

## 3. Connect your phone

1. Send the web app link and the phone key to yourself in a private note, and open it on your phone.
2. Open the app's address in **Chrome**.
3. Paste the link and the key, and tap **Connect**. Your records load. Delete the note.
4. In Chrome's menu, tap **Add to Home screen**, then **Install**.

## Good to know

- **If your phone is lost:** in the Sheet, choose **Kharchay > Make a new key**. The old phone can no longer sync. Records already on it stay there, so also erase the phone with Google's Find Hub.
- **New phone:** connect it with the same link and key.
- **Changing the Sheet by hand:** you can edit amounts, dates and notes. Do not change the ID column or the column headings. The **Summary** tab adds up each account.
- **Changing `Code.gs` later:** paste the new code, then choose **Deploy > Manage deployments > Edit**, pick **New version**, and deploy. The link stays the same.
- **Bank pictures:** every bank has a badge with its letters. To use a picture, open an account, tap the pencil, then **Choose picture**.
- **Updating the app:** upload the changed files here again. The phone picks them up the next time it opens online.

## Files

| File | What it is |
|---|---|
| `index.html`, `styles.css`, `app.js` | Screens |
| `core.js` | Storage and sync |
| `banks.js`, `defaults.js`, `icons.js` | Bank list, starting categories, icons |
| `Code.gs` | The script you paste into the Google Sheet |
| `sw.js`, `manifest.webmanifest`, `icon-*.png` | Installing and offline use |

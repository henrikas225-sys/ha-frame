<img src="custom_components/panel_frame/brand/icon.png" width="84" alt="Frame">

# Frame for Home Assistant

Manage a weather and photo slideshow for a small wall display. Preview build 0.1.3.

## Install using Home Assistant Marketplace

[Open Frame in Home Assistant Marketplace](https://my.home-assistant.io/redirect/hacs_repository/?category=integration&owner=henrikas225-sys&repository=ha-frame)

1. Open the link above as an administrator in Home Assistant 2026.11 or later. If the project is missing, use **Settings → Marketplace → Add from link** and paste [https://github.com/henrikas225-sys/ha-frame](https://github.com/henrikas225-sys/ha-frame). Choose **Integration** if prompted.
2. Select **Install** and confirm setup. If you closed setup, open **Settings → Devices & services → Add integration → Frame**.
3. Refresh your browser or reopen Companion and open **Settings → Devices & services → Frame → Configure → Open gallery**. The panel (`/panel-frame`) is hidden from the sidebar by default, including on upgrade. Enable **Show in sidebar** and save to restore the shortcut without restarting. The integration registers its own frontend. No ZIP extraction or manual JavaScript registration is required.

For updates use **Settings → Updates**. Restart Home Assistant when prompted and refresh open clients.

## Add the card

Open a dashboard editor, add **Frame** from the card picker and save. Use this equivalent configuration if you prefer the manual card editor.

```yaml
type: custom:frame-card
album: nspanelpro
```

This preview supports one shared album. Select an available weather entity in **Frame → Slideshow settings**. The first slide uses the built-in five-day forecast. Tapping a photo opens weather details. Swipe to change slides. The weather source must support daily forecasts.

## Gallery

Use a phone or computer to add up to 60 photos, each up to 35 MB before processing. Use formats your browser can decode. Export incompatible HEIC files as JPEG. Drag within the preview, zoom and rotate before adding. **Auto all** accepts the current crop and center-crops remaining images. Only the 480 × 300 WebP or JPEG copies are sent to HA. Keep your originals to recrop later.

To migrate local pictures, **Paste list** accepts one local path per line or a JSON array. Alternatively, **Import list** accepts a local JSON file containing an ordered array of paths like `["/local/photos/photo1.jpg","/local/photos/photo2.jpg"]`. Use simple filenames. The browser reads each file from the same HA instance. Existing files are left untouched. Items under /local remain accessible without HA login.

Use arrows or drag tiles to reorder. Hide retains a photo. Delete permanently removes the album copy after confirmation. Gallery actions save immediately, so save pending settings before changing photos. Shuffle creates a random order on album load. Weather every 0 means once per cycle. The night slider follows sun.sun. The slideshow pauses when the page is hidden.

## Privacy and testing

Gallery management requires an administrator. All authenticated users can request active photos. Disabled photos remain accessible to admins. Images are part of HA storage and may appear in backups. Protect those backups. Assets contain no personal images. The album is stored as a single record, so edits rewrite it. Inventory and images are fetched separately over the authenticated HA connection.

Run `node tests/card.cjs` and `python tests/images.py` (Pillow). These isolated checks do not replace testing installation, uploads and display on real hardware. Test on a separate dashboard before switching an existing panel.

Wall displays can use a non-admin account. Active photos load immediately. Non-admin clients refresh album metadata every minute while visible and on reconnect. Editing remains admin-only.

# VRCAL 1.5.0-preview.5

## Missing library.sqlite at startup

- Check the disk first. If you deleted the library, restore the original folder and related database files from the Recycle Bin, then retry. If you moved it, locate the folder containing `library.sqlite`.
- With an exported `.vrclib.json` or `before-restore-*.json`, choose **Restore backup**, select the file, then choose a parent folder outside drive C and confirm the new path.
- Without a database or backup, choose **Create empty library** and add your original asset folders again. Scanning cannot recover notes, favorites or manual matches.

Both options create a separate folder. The old location stays untouched. A backup contains library records. Asset files and Unity projects require separate copies.

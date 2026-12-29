# VRCAL 1.5.0-preview.5 · Windows x64

## Keep several products on one card

In Match review, choose **加入关联商品** for each extra item. Use **使用此商品** last if you want to set a primary product. Manage additional BOOTH and Xianyu links under **关联商品** in the asset details.

Review uses product descriptions, bonuses, child folder numbers, avatar names and local cover comparison. Explicit Xianyu clues skip BOOTH fallback. Under **AI 增强匹配**, enable the optional **AI 核对商品详情** and save with consent to compare up to six verified listings per call. Only filtered names, inferred avatar names and excerpts from public listings go to the provider. Images stay local. Query generation and candidate review share the daily limit. You decide what to link.

## Optional AI match assist

Open **Match review → AI 增强匹配**, select a provider, enter your API key or reuse a saved key, enable the option, review the disclosure and save. Turn on online lookup. Retry a card to check an older item.

Normal matching runs first. Only when it finds no reliable result does this optional feature send filtered filename, shop and item clues to your provider. A built-in prompt asks for up to two search phrases, preserving edition names and trying Japanese keywords. BOOTH receives those phrases. Check the real listings before accepting one. Files, full paths and notes stay local.

The shared limit defaults to 20 calls a day, up to 3 a minute. Calls can cost money, including failed attempts. Cached suggestions last up to 7 days. Reopen the settings to see any service or quota issues.

## Find a product from a package

Choose **Refresh assets** once for an existing library. Enable online lookup, then run enrichment. The app reads paths such as `Assets/Shop/Item/…` inside Unity packages and checks shops and items on BOOTH. It also tries spaced names and Japanese keywords. Unity can stay closed.

Review ambiguous versions or bundles before linking. To check a manually managed entry again, use **Force rematch** from its context menu. The original source stays until you confirm a replacement. Explicit Xianyu markers stay local until you choose Xianyu search.

The scanner samples package contents and checks up to two embedded Unity packages per ZIP. Identical packages up to 128 MB can reuse a unique confirmed source. Restore a project backup from **Hidden assets** to show it again. Files stay in place.

Online queries can include product names, shop names and item IDs. Packages, projects and local file fingerprints stay on your computer.

## Open the app

1. Extract the entire Folder ZIP to a new folder. Run **VRC素材库.exe** there. You can also use the single portable EXE.
2. Choose a library location outside drive C. Keep your library, asset folders and backups separate. When upgrading, close the previous app and pick the parent of the existing VRChatAssetLibrary folder if prompted.
3. Drag a folder or ZIP onto **All assets**. Use **Settings & backup → Asset folders → Add asset folder** to watch a larger folder on your next **Refresh assets**.

## Find new clothing

Press **Ctrl + F**. Search for **Airi dress** to find both words. Click **Filters** and choose **Last 7 days**, an archive type, or **Untagged**. Enter **trial demo** in **Exclude words** to hide results containing either word. Calendar dates include the end day.

Click × on one filter to remove it. The heart beside the filters saves a smart view. Open it again under **Collections & smart views** to refresh the date range.

## Compare assets

Check the top left corners of two to four cards. Click **Compare assets** and **Differences only**. Compare local avatar names with the avatars listed by the seller. Use **3D 预览** to see a static preview. Check movement and clipping in Unity.

## Match products and covers

Enable networking and select **Enrich online**. Under **Match review**, check the creator and click **Use this product**. For your own cover, choose **Change cover** or scan a folder containing dress.zip and dress.png together.

## Keep files safe

Use **Hidden materials** to bring hidden items back. Removing a folder under **Asset folders** stops scanning it. Confirming deletion moves original files to the Recycle Bin.

In **Settings & backup**, select a location and choose **Export backup**. Copy original assets and projects separately. Use **Restore backup (merge)** to bring your library records back.

## Missing library.sqlite at startup

- Check the disk first. If you deleted the library, restore the original folder and related database files from the Recycle Bin, then retry. If you moved it, locate the folder containing `library.sqlite`.
- With an exported `.vrclib.json` or `before-restore-*.json`, choose **Restore backup**, select the file, then choose a parent folder outside drive C and confirm the new path.
- Without a database or backup, choose **Create empty library** and add your original asset folders again. Scanning cannot recover notes, favorites or manual matches.

Both options create a separate folder. The old location stays untouched. A backup contains library records. Asset files and Unity projects require separate copies.

## Shortcuts and updates

Press **F1** for help and **Esc** to close it. Press **Space** to select a focused card and **Enter** to see details. Use **Ctrl + mouse wheel** to zoom.

Download previews and Folder ZIP updates manually from GitHub Releases. The stable version remains 1.4.3. Some workflows use Chinese labels.

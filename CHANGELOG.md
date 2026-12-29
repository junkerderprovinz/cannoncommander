# Changelog

Every release is written by hand. The full notes for each release are in
[`.github/release-notes/`](.github/release-notes/) and on the
[releases page](https://github.com/junkerderprovinz/cannoncommander/releases).

## v1.6.10 (2026-12-29)

**TL;DR:** On Windows and Linux desktops, CannonCommander now asks for administrator rights when you rename, create or save something in a protected folder, as it already did for copying. On Windows you can also add a program to the Start menu from the context menu. After the update, reload any CannonCommander tab that is still open.

## ✨ Added

- **Start menu.** Right-click a program on Windows and choose "Add to the Start menu". Windows shows it there after about a minute, and a right click pins it. The same entry takes the program out again.
- **Administrator rights in the editor.** When you save a file the system protects, such as the Windows `hosts` file, the desktop app asks for administrator rights and then saves. The file keeps its owner and permissions.

## ⚡ Improved

- **Create shortcut is in the short context menu.** You no longer need Shift to get to it.
- **CannonCommander describes itself without naming Unraid.** It runs as a container and as an app for Windows, Linux and macOS, so the sidebar and the other descriptions now say so in all languages.
- **Fresh building blocks.** GlimStone 5.4.8, ParleyPort 1.6.7, Wails 3.2.0 and go-ffmpeg 1.9.0.

## 🐛 Fixed

- **Renaming and creating in protected folders.** Copying into such a folder asked for administrator rights, but renaming a file or creating a file, folder or shortcut there just failed. These ask now too.
- **A job no longer stays at 0 %.** After an update of the server, a page that was still open could stop getting news from it, so a finished move looked stuck. The page now reconnects by itself.
- **Checkbox text in windows.** A line such as "Keep this window open when done" was squeezed into a narrow column. It has the full width again.

## v1.6.9 (2026-12-29)

**TL;DR:** When a scan met a named pipe, CannonCommander stopped reading folders altogether, so a search like `*.mkv` missed everything that arrived later. Scans get past pipes now. After the update, new files turn up once the first scan has read their folder, which can take a while on a large server. A window you confirm also goes away without flashing up once more.

## ⚡ Improved

- **GlimStone 5.4.6.** The interface moves to the newest GlimStone. Its changes are for apps with a fortress phrase, so CannonCommander looks the same.

## 🐛 Fixed

- **A named pipe no longer stops the scan.** Some containers leave named pipes in their folders, and opening one waits until another program writes to it. The scan waited forever and never reached the other folders. It now opens regular files only.
- **A search finds what an unpacker wrote during a scan.** When a program such as a downloader kept writing into a folder during a long scan, CannonCommander treated that folder as already read, so a search missed the files in its subfolders. Each scan now counts from the moment it started, so the next one reads such a folder again.
- **A folder with an old date is read again.** Some unpackers give a folder back its original date, so a scan could take it for unchanged and miss the files inside. CannonCommander now compares that date with the one it stored and reads the folder when they differ.
- **A confirmed window closes without coming back.** After you confirmed a question, for example Really delete? or Replace in a name conflict, the window could show up again for a moment before it closed. It now fades out.

## v1.6.7 (2026-12-28)

**TL;DR:** If you sign in at the same moment your password changes, CannonCommander now keeps the new password. The sign-in comes from ParleyPort 1.6.5, which carries this fix. You don't need to do anything.

## ⚡ Improved

- **ParleyPort 1.6.5 and PommelPorter 1.3.5.** The sign-in kit moves up and brings websocket 1.8.17. The Windows installer follows GlimStone 5.4.5, and when a step fails its notes no longer cover the buttons.

## 🐛 Fixed

- **A sign-in during a password change keeps the new password.** If you signed in at the same moment the password changed, CannonCommander could hold on to the old one. Now it only ever takes the password that is in force.

## v1.6.6 (2026-12-28)

**TL;DR:** The desktop app can update itself on request, the accent row offers your system's colour, and What's new shows the release notes of the version you run. After a move, the folder you moved from shows the change right away. Nothing to do on your side.

## ✨ Added

- **Update now in the desktop app.** Settings › Info has an Update now button that fetches the new version and offers a restart, instead of waiting for the daily check. On a copy installed for all users the button goes through the update task, so it works there once that task has run with this version.
- **Your system's accent colour.** The accent row on Settings › Look offers the colour your desktop is set to, on Windows, macOS and Linux. In the browser, Firefox and Safari pass it on.
- **The release notes in What's new.** The window shows the notes of the version you run, with older versions below to open. It works offline, since the notes come with the app.

## 🎨 Design

- **The crypto window goes straight to the code.** Its heading and the appeal are gone, so the address stands right under the coin you picked.

## ⚡ Improved

- **Fresh libraries.** GlimStone 5.4.5, so the ok, warning and failed marks draw in green, orange and red, and a tab strip short of room keeps its words before its glyphs.

## 🐛 Fixed

- **A move shows in both panels at once.** When a window such as the job window was still open, files you moved away, for example from a network drive to the desktop, stayed in the source panel until you refreshed it.
- **No rclone row in the desktop app.** The Info card offered to download rclone, which the desktop app does not use, since remote storage stays with the server.
- **The phone menu of the manual keeps the current page in view.** The language menu and the theme switch sit below the page list instead of covering it.

## 🌐 Translations

- Update now, its messages and the What's new window are translated into every language.

## v1.6.5 (2026-12-27)

**TL;DR:** The manual is rewritten, shorter and up to date, and now comes in German too. Files you share to a cloud land in a folder with an English name, and two small slips in the interface are fixed. Nothing to do on your side.

## ✨ Added

- **The manual in German.** Every page of the [documentation](https://junkerderprovinz.github.io/cannoncommander/) also comes in German, with pictures of the German interface. The language menu at the bottom of the sidebar switches between German and English.

## ⚡ Improved

- **A shorter manual that matches the app.** Every page was checked against the current interface and cut down to what you need, and every picture was taken again. New sections cover your last session, the sidebar, name conflicts, hard links, who uses a folder, ratings and the office server tiles.
- **Fresh libraries.** GlimStone 5.4.2.

## 🐛 Fixed

- **Files shared to a cloud land in CannonCommander/Shared.** The folder had a German name in every language. Links you made before keep working, and their files stay where they are.
- **The conflict window keeps its spaces.** The sizes and dates of the two files ran into "larger" and "newer", as in "50 MBlarger".
- **The terminal hint points at the right place.** When the terminal is off, the hint sends you to Settings › System, where the switch is, instead of Integrations.

## 🌐 Translations

- The terminal hint and the cloud folder hints are corrected in every language.

## v1.6.4 (2026-12-26)

Before you move, rename or delete a folder, CannonCommander tells you which containers and VMs use it.

## ✨ Added

- **You see who uses a folder before you change it.** If CannonCommander can reach the Docker engine or libvirt, as on Unraid, the move, rename and delete windows list the containers and VMs that use the selection and the path each one sees it under. When one of them holds the whole path, you're asked before anything happens.
- **A new remote starts from a tile.** Settings › Remotes opens with three tiles: Cloud, Object storage and Server. Each one opens the picker with only its own kind, and your remotes are listed below once you have one.

## 🎨 Design

- **The sign-in card has a button for each way in.** Account & security starts with an empty card holding buttons for the password, two-factor and passkeys. The passkey button shows a passkey picture.
- **Settings use more of a wide screen.** The pages grow up to 1100 pixels wide.
- **Notices sit where they belong.** An rclone error shows as a red notice. The note about a missing rclone moves into the (i) of the Remotes card.
- **Card buttons stay on one line while they fit.**

## ⚡ Improved

- **Fresh libraries.** GlimStone 5.4.0 and ParleyPort 1.6.4.

## 🐛 Fixed

- **The copy window doesn't flash behind a question.** A conflict, link or parity question closed before the copy appeared, so the copy window flashed up in between. A confirmed second press also jumped back to its first label while the answer was still on its way.
- **Cancelling the password question just ends the change.** You no longer get a warning for it.
- **Signing in is safer.** After you sign out other sessions, change your password or switch two-factor, the next sensitive change asks for your password again. A second reset code no longer cancels the first one. Wrong reset codes only hold back the address they come from, so a stranger can't block your own reset.

## v1.6.3 (2026-12-24)

CannonCommander 1.6.3 closes a security hole, so please update soon.

## ⚡ Improved

- **You see why a source or a remote wasn't saved.** The window shows the server's reason.
- **A remote that can start a program is marked.** Settings › Remotes names the option, so you can remove a remote you didn't set up yourself.
- **Fresh libraries.** GlimStone 5.3.5.

## 🐛 Fixed

- **A remote can't start a program on the server.** An admin, or an API token with write access, could give a remote an option that makes rclone run a command. Without a password, everyone who reaches the port is an admin. CannonCommander refuses these options on new and changed remotes. Sources and remotes also stay out of its data folder and away from the programs it runs.
- **A remote on a folder of this server follows the rules for that folder.** Each file is checked again once rclone has written it, so copying into such a remote takes longer. It can't set its own `encoding`, a cache over it can't use `tmp_upload_path`, and rclone makes no public links for it. CannonCommander's own share links still work, and cloud remotes are as fast as before.
- **rclone comes back after a failed start.** If it quit before it answered, CannonCommander never started it again.
- **The field you type in stays visible in light mode.** It turned white and vanished on a white card. It takes a hint of your accent colour instead.

## v1.6.2 (2026-12-21)

Both panels come back where you left them, and the bug report brings everything needed to look into a problem.

## ✨ Added

- **Both panels come back where you left them** ([#125](https://github.com/junkerderprovinz/cannoncommander/issues/125)). After a restart or a new sign-in, each panel reopens with its tabs and folders, on the tab you had open, and the panel you worked in last is active again. A folder that is gone opens the nearest folder above it, and a link to a folder still opens that folder. Switch it off under Settings › General › Reopen last session, and the left panel starts in the start folder as before. Thanks to @tpullano for the idea.
- **The bug report is a ZIP file.** Under Settings › Info, an admin downloads it from the Help card: the system and its limits, a short CPU profile, the running goroutines and memory, the helper tools, the sources and the index, the settings, the jobs and the recent log. Passwords, keys and credentials stay out. The bug form on GitHub asks for it.

## ⚡ Improved

- **The phone's bottom bar shows its icons alone.** It looks like the bar in the other GlimStone apps, so its label setting under Settings › Appearance is gone. Screen readers still read the name of each button.
- **Fresh libraries.** GlimStone 5.3.0, with Go 1.27 and Alpine 3.25 under the image.

## v1.6.1 (2026-12-20)

Deleted files skip the bin once you switch it off, a double click fits a column to its content, and windows grow with long file names.

## ⚡ Improved

- **Windows grow with long file names.** Copying, moving, deleting, packing or sharing a file with a long name opens a wider window, and a name longer still wraps, so you never have to scroll sideways.
- **The last column has a line to drag.** You can make it narrower or wider like every other column, and the space beside it stays empty.
- **Fresh libraries.** GlimStone 5.2.3.

## 🐛 Fixed

- **Deleting follows the switch for the bin.** With **Use the bin** off, the delete window still offered the trash first. It now offers only **Delete for good** and asks with a second click. The duplicate files window sent everything to the trash whatever the setting said, and follows it too.
- **A double click fits a column to its content.** Each double click on the line beside a column made it wider. The column now takes the width its content needs and keeps it.

## v1.6.0 (2026-12-17)

Quick looks stay pinned, on top and zoomed, songs and photos take stars in the list, shares go out through other services, and dates follow your region.

## ✨ Added

- **Pin a quick look.** The pin in the quick look's head keeps that window open, and the next file you look at opens in a window of its own beside it. A pinned window closes with its X, and a second click on the pin lets it go.
- **Quick looks on top.** The button beside the pin keeps quick look windows above every other window.
- **Zoom in the quick look.** Hold Ctrl and turn the wheel to zoom a picture, a page or a text around the pointer, and drag to move a zoomed picture. A button in the head shows the zoom and takes you back to the whole file.
- **The wheel walks through the folder.** Where the quick look has nothing left to scroll, the wheel moves on to the next or previous file, as the arrow keys do. A pinned window stays with its file.
- **Rate songs and photos.** Click a star in the Rating column, or pick Rating from the row menu for every selected file. MP3, FLAC, Ogg, Opus and JPEG keep the stars where Windows Explorer and the music players read them, and the file stays the same file, with its owner, rights and links.
- **Half stars for songs.** The left half of a star gives half a star, which MusicBee and MediaMonkey read and Explorer rounds up. Photos keep whole stars, the only kind Explorer and Lightroom show for them. Stars a photo carries in its XMP, from Lightroom or Explorer, show in the Rating column.
- **Explorer's columns.** Music adds disc, BPM, bit depth, conductor, lyricist, label, compilation, comment, copyright, key, mood and encoded by. Photos add title, subject, author, keywords, program and the camera settings Explorer lists. Video adds director, producer, studio, release date, total bitrate, chapters, video streams, 360 degrees and 3D. Documents add categories, keywords, company, manager, dates, editing time, slides, revision, language and template. Programs add description, product name, product version, copyright and original file name.
- **Mails as a group of their own.** Saved .eml and .msg mails show sender, recipients, CC, subject, sent and received dates, number of attachments and importance.
- **Share through a provider.** Besides your own link, a share can go out through CastleParcel, Gokapi, Zipline, Nextcloud or a cloud such as Google Drive, Dropbox, OneDrive, pCloud, MEGA or Box through one of your remotes. The files go there as a copy, to CastleParcel encrypted with a key only the link knows. You connect providers under Settings > Integrations, pick one in the share window and can make one the default. The window says what a provider cannot do, such as an expiry date or a password, and deleting a share takes its CastleParcel link down too.
- **A Region setting.** Settings > Appearance > Region picks the country whose way of writing dates, times and numbers CannonCommander uses, with every country listed by flag and name. Automatic takes the region from the browser or Windows when its language matches the app's, and shows which one it found.
- **Web links preview their page.** A `.url`, `.webloc` or `.desktop` link shows the title, picture and description of the page it leads to. When the page has a video, it plays in the site's own player inside the preview, from YouTube, Vimeo, Dailymotion or any other page that offers an embedded player. The server fetches the page and its picture, so only the player itself comes from the site.
- **HTML files open as pages.** A saved web page or an HTML report shows as the page it draws. No script runs in it, and pictures or styles from other servers stay out, so opening a file tells no one.
- **Drop a link from your browser.** Drag an address or a link from a web page onto a folder, and CannonCommander saves it there as a `.url` shortcut named after the page.
- **A preview for fonts.** A TrueType, OpenType or WOFF font shows its name, the alphabet, the digits and a sample sentence in sizes from 12 to 72 pixels, all drawn in the font itself. A field above the sizes takes your own text, which stays while you step through a folder of fonts.
- **A ground tone.** Settings > Appearance > Colours gives the app's grey a colour of its own. Ground tone picks it, and Strength sets how much of it shows: neutral, soft or strong. Left alone, the tone follows the accent.
- **Up and refresh beside the back arrow.** The arrow pointing up takes the panel to the folder above, as Backspace does, so a folder you opened through a shortcut leads back up its real path. The round arrow reads the folder again, as Ctrl+R does.
- **Reorder tabs and shortcuts by dragging.** Drag a tab sideways or a shortcut in the sidebar up or down, and the others make room. Dragging a shortcut out of its card puts every shortcut back where it was.
- **Hidden notices come back.** A notice you closed, such as the hint about the MCP port, can be shown again from the settings.
- **Port from the environment.** `CC_PORT` sets the port inside the container and wins over `http.port` in config.yaml. A value that is no port number stops the start with a message that names it.

## 🎨 Design

- **Windows with a picture at their head.** Questions, name fields, forms and tool windows open in one frame with a picture above the text. Deleting a layout, a rename preset, an office server or a connection asks with a second click on the same button instead of a separate prompt.
- **Jobs show their route.** Copying, moving, linking, deleting, packing, unpacking, splitting, combining, uploading, loading from an address, testing archives and making checksums all run in a job window that draws the way from source to target.
- **Integrations in one place.** Settings > Integrations holds the office server, the providers links go through, ArrowLoop and MCP. A connected service is a row with its mark and buttons to test, edit and remove it. Thumbnails and video playback move to File list, WebDAV to Shares, the rclone line to Remotes and the terminal to System.
- **Pickers with tiles.** Providers and office servers are picked from tiles that carry each brand's own mark and colours, without a search field, and the first tile has the focus as soon as the window opens. The form for the picked one stands right under its name.
- **Pictures in the house style.** The welcome screen, the stand-in cover of audio files and the pictures of empty folders and lists are drawn in flat fills, the way the other apps draw theirs. The cannon on the welcome screen fires once as it lands, and the empty basket, trash and share list show only their picture.
- **Whole names on tiles.** In tiles and large tiles a file name wraps over as many lines as it needs instead of ending in dots, as in Explorer.
- **Menus and lists light in the accent.** The entry under the pointer in a menu, and the highlighted option of a list such as Language or Region, take the accent colour. A second click on the button that opened one closes it again.
- **A swatch of your own for the accent.** Next to its eight presets, the accent row has one more swatch that opens the colour picker for any colour you like.
- **Quick look buttons light in the accent.** A pressed pin or on-top button shows its symbol in the accent colour, without a circle behind it.
- **Smaller touches.** Status pills show warnings and errors by their colour alone, empty cards keep their Add button, language, region and ground tone use GlimStone's own pickers, and the context menu spaces its rows like any other card.

## ⚡ Improved

- **The quick look grows with the file.** A large picture, film, PDF or document page opens as large as its own resolution allows, up to nine tenths of the screen. Small files keep the size you gave the window, and a quick look you pull to another size keeps it.
- **Every page and the whole file in the quick look.** PDFs, office documents and presentations show all their pages one after another. Spreadsheets, texts and Word files show in full and scroll.
- **Files without a preview show their icon.** For such a file, the quick look and the preview pane show its icon and properties instead of its first bytes. The full viewer still shows the bytes.
- **The system icons switch decides for programs too.** With it off, every file keeps CannonCommander's icon, programs included. Folders always keep CannonCommander's icons.
- **The preview shows a file that was replaced.** When a file changes on disk while it is open in the preview or the quick look, it loads again as soon as the folder notices the change.
- **Folder comparison side by side.** The two folders stand next to each other, and gathering folders or setting permissions warns first about what it will change.
- **Every column in one request.** The details view fetches all metadata columns of a folder at once, and the length column stands in both the music and the video group as one column.
- **Fresh libraries.** GlimStone 5.2.2, ParleyPort 1.5.4, PommelPorter 1.3.3, vite 8.4.4, klauspost/compress 1.21.0, go-sqlite3 1.14.55, go-ffmpeg 1.8.0 and newer golang.org/x packages. The container image takes the Alpine security updates published since its base image was built.
- **The Flatpak builds on dependency updates.** A pull request that changes the lockfile or a go.mod builds the Flatpak, so stale offline sources show before a release.

## 🐛 Fixed

- **English dates follow the reader's region** ([#103](https://github.com/junkerderprovinz/cannoncommander/issues/103)). English always wrote dates the British way, so a reader in the US saw 09/12/2026 for December 9. The list and the details now write 12/09/2026 there, and the search reads a typed date such as `modified:>12/01/2026` in the same order. Thanks to @omarahmed786 for the report.
- **Desktop updates no longer get stuck.** If CannonCommander stayed open across two updates, the next update could not replace the program, and every one after it failed with "access denied". The update now moves the old program aside under a new name and finishes.
- **The AppImage opens its dialogs on newer Linux.** On Debian 13 and similar systems, GTK used the system's image loaders instead of the ones inside the AppImage, and the app quit as soon as a dialog showed its first icon.
- **Saving while the app is busy.** Saving an account, a label or an MCP key could fail with "database is locked" when the app was writing something else at the same moment. It now waits its turn.
- **A PDF in the quick look no longer keeps the app busy.** Its window sent its shape to the app up to 120 times a second.
- **No scroll bar in the quick look for a fraction of a pixel.** When the content's height ended in a fraction, as a video player's often does, the window came out a pixel short and showed a scroll bar.
- **Go to line** past the end of a file goes to the last line again.
- **A symbolic link** gets its target and folder fields back in the window that makes one.
- **A new shortcut** keeps its name field, and an empty name field is no longer marked as wrong before you type.
- **A copy to a full target** asks about the disk first and no longer offers a check afterwards that could not run.

## 🌐 Translations

- Every new text in all 42 languages, from the Region setting and the web and font previews to the new windows, providers and quick look buttons. Where a language has a well-known sentence that uses every letter, the font preview shows that one. In German, splitting a file is called aufteilen, so it is not mistaken for sharing.

## v1.5.0 (2026-12-08)

The app starts and opens folders sooner, the right-click menu is short with the rest on Shift, the quick look can leave the window, the preview plays every video and shows Office and Adobe files, and CannonCommander finds the office servers running next to it.

## ✨ Added

- **Drop folders on the shortcuts card.** Drag one or more folders onto the card and they become shortcuts. Drop them on the upper or lower edge of a shortcut to put them right there. A thin line shows the place.
- **Drives get names of their own.** Rename a drive or a network drive from the folder tree, the drives card, This PC or with F2 and type the new name in place. The drive then appears as "Data (D:)". The path stays the same, so shortcuts, tabs and links keep working. An empty name brings the usual one back.
- **A short right-click menu, with the rest on Shift.** A right click shows the commands you use most. Hold Shift for Copy to, checksums, links and the other rarer ones. Under Settings › Context menu you decide for each entry whether it shows always, only with Shift or never. "Show more options" still opens the Windows menu, and Shift+F10 opens it straight away.
- **Every shortcut can leave the sidebar.** Home, Desktop, Downloads, the trash and the other fixed rows can be unpinned like your own shortcuts, and the plus button beside the heading brings them back. In the desktop app the section is called Shortcuts, like the card.
- **The quick look leaves the window.** In the desktop app on Windows and Linux it opens in a window of its own, so you can drag it anywhere on the screen or onto a second monitor.
- **Every video plays.** Videos the built-in browser cannot play, such as old AVI, WMV or MPEG-2 files, are converted by ffmpeg while they play. If even that fails, the preview offers to open the file in your video player.
- **Office files of every kind in the preview.** Besides docx, xlsx and pptx the preview reads doc, xls, ppt and rtf from Office 97 to 2003, the OpenDocument files odt, ods and odp, and the templates and macro files of Word, Excel and PowerPoint. In the browser build too.
- **Adobe files in the preview.** PDF, Illustrator, EPS, PostScript, Photoshop (psd and psb), InDesign (indd and idml) and XD files show their pages or their own preview picture. Ghostscript, which comes with the app on Windows, macOS and Linux and in the Flatpak, draws EPS and PostScript files that carry no preview.
- **Saved mails read like mails.** An eml or Outlook msg file shows its sender, recipients, time, attachments and text. Pictures from the web stay out, so no sender learns that you opened the mail.
- **Columns for each folder.** The name moves like any other column, so in a music folder the track number can stand before it. Columns you change in a folder stay with it and pass on to its subfolders, as in Explorer. A right click on the header gives them to this folder and all its subfolders, to every folder, or resets the folder's own.
- **Ratings for music.** A rating column in the music group shows a song's stars. It reads the stars Explorer, MusicBee, MediaMonkey or foobar2000 wrote into the file, and the search finds them with `rating:>=4`.
- **CannonCommander finds your office server.** The Office card under Settings › Integrations lists the OnlyOffice, Euro-Office and Collabora containers it finds through the Docker socket, and Connect takes over the address and, for OnlyOffice and Euro-Office, the JWT secret, tests the connection and saves it. Without the socket, as in the desktop app, in a Proxmox container or on umbrelOS, Look for an office server asks the one machine you name on the ports office servers usually use. The [office guide](https://github.com/junkerderprovinz/cannoncommander/blob/main/docs/integrations/office.md) explains which address it picks and what to do for Collabora.
- **A saved search runs below the folder you open it in.** Save `*.mkv` once and it lists the videos below whichever folder the panel shows, with its own hits for each folder. Opened from another view or inside an archive, it goes to the folder it was saved in.
- **Moving files offers Replace first when a name is taken.** What you move usually comes to take the place of what is there. Copying still offers Keep both first.
- **Light, Icons and Layout under Settings › Appearance.** Light picks how light falls on cards and buttons (Off, Edge or Glow), Icons draws every icon filled or as lines, and Layout shows the settings on cards or lays the groups flat on the page. CannonCommander saves them with your other settings.
- **The README covers Synology, QNAP and UGREEN.** It explains where compose.yaml goes in Container Manager, Container Station and the UGOS Docker app, which folders to hand over, which user IDs to set, and what to drop if your NAS refuses the lines for remote storage.
- **Donations the way every app of mine takes them.** Coffee, PayPal and crypto open the same windows as in my other apps. The crypto window offers Lightning under Bitcoin and shows a QR code for every address, and PayPal's buttons appear inside the app.

## 🎨 Design

- **GlimStone 5.0.6.** The ground, the cards and the text take stone tones with a hint of your accent colour, cards, fields and menus lose their frames, and buttons in a state colour are soft washes. An empty list is a card as tall as the next one. The warnings in the copy and permission windows sit on the same orange wash, and a disabled control dims its words instead of fading out.
- **The typeface ships with the app.** CannonCommander uses IBM Plex Sans, with Noto Sans for Arabic, Hebrew and Thai, and loads no font from Google.
- **The settings stand in four groups: Personal, Files, Access and System.** With cards (Settings › Appearance › Layout) the pages stay a column of tiles that you drag into your own order, or move with Alt and the arrow keys. Without cards they are a list under the group titles, and on a phone the list and the page take turns. The column and the page scroll on their own, so the last tiles stay in reach on a long page. Only the open tile carries the accent colour, and the others keep a grey icon until you point at them.
- **Every row in a settings list shows one action and a More button.** Sources, shares, users, groups, access rules and the MCP keys keep the action you come for, such as Edit or Copy link, in view and put the rest under More actions. Under the pointer both stand off the row, with Sunflower and the other light accents too.
- **The Security tab looks like your connections.** Tokens, passkeys, sessions and sign-in services show the service's logo or the kind's glyph on a tile, the name over a quiet line, and the buttons at the end. A long name wraps instead of being cut off. The password question is a switch in the password card, and a sign-in service's switch sits at the end of its name's line.
- **Empty cards look like an empty list.** Without a password, the password card says "No password yet" over Set a password, and two-factor that is off says "Not set up yet" over Set up.
- **The open place in the sidebar and the folder tree takes the accent colour.** Marked files keep their soft wash, since a list often has dozens of them.
- **Large symbols on cards.** In the card view a folder or file without a picture shows its symbol large, with no tile behind it.
- **A quieter pin.** Files kept on the device get a small grey pin, which draws less attention than the green one.
- **Unpack sits right below Pack** in the context menu, and Properties is always the last entry.
- **The Info page as in my other apps.** Version, Components, Help and About are GlimStone's cards. Version numbers read as plain text and only light up under the pointer.
- **A quick look without a frame.** Its name bar and the controls of songs and films only show while the pointer is over it.
- **A song's quick look is as narrow as its cover.** The cover fills the window, and the waveform below it is just as wide. Pull the top or bottom edge to make it larger, and the width follows.
- **Wide, low pack and unpack windows.** One line at the top shows what is packed or unpacked and where it lands, with the options in two columns below and no section labels.
- **The More button in the text editor stands on a fill like the buttons beside it.** On a narrow window it shrinks to the symbol, as Find does.
- **The installer follows PommelPorter 1.3.1.** Its window takes GlimStone, with the same stone and typeface as the app, and a folder with spaces after `/D=` installs where it should.

## ⚡ Improved

- **Jobs stay in view.** Copy, move, delete, pack, unpack, split, combine, fetch and sync run in a window that shows the progress until you press "In the background". A paste or a drop opens such a window as well. A click beside it no longer puts it away. The corner only reports how a job went once its window is gone.
- **A freer quick look.** The preview takes the shape of the picture or film and shows it without a frame. Drag it anywhere on the screen and pull any edge or corner to resize it. The app remembers its size and place on each device. A double click on its name bar brings back the size and place it started with. While it is open, a click on another file shows that file.
- **Songs and documents fit.** A PDF, a Word file, a slide show or an Adobe file opens at the size of one whole page. A song opens without a scrollbar, and a text keeps the height you pull it to.
- **The real wave of every song.** ffmpeg reads the whole song, so the waveform shows how loud it really is from start to end, for large files too. The played part glides along with the music.
- **Folders open at once.** Only the first folder after the start brings its rows in one by one. Every folder opened later shows up straight away, small ones on slower computers included.
- **A quicker start on Windows.** At startup the app skips network drives when it looks for its own data folder. With a cold network cache that search held the window back for up to 50 seconds.
- **A slow start says why.** If the server is not ready after ten seconds, the log records what it is waiting for.
- **One update switch.** The version card has a single switch, Update automatically. The Docker image still looks for a new version when you open Info and shows it there.
- **The file index needs much less memory.** After a full scan each indexed folder takes about a third of the memory it used to, and the index stops growing while the scans work through the shares. On a server with three million folders that frees several hundred megabytes.
- **Full scans leave unchanged files closed.** A file whose size and time haven't changed since the last scan keeps the type the index already knows, so a full scan doesn't read its first bytes again. On a share of millions of Storj pieces, whose ending CannonCommander doesn't recognise, that reading made a full pass take longer than a day.
- **The cache of resolved paths has a limit.** CannonCommander remembers up to 10,000 real paths and lets the one it used least recently go first, so a client that walks a whole share can't make it grow without end.
- **The office probe stays on the host it was given.** A test or a search that an office server answers with a redirect to another machine counts as no answer, so the JWT secret never travels to a host you didn't name.
- **The sign-in comes from ParleyPort 1.5.0.** The kit has no version of its own, so CannonCommander follows ParleyPort's releases. It carries go-jose 4.1.9, the fix ParleyPort asks sign-in services to take.
- **A steadier Flatpak build.** The build installs the GNOME SDK for its own user instead of updating the copy in the build image, where the update could fail with "Invalid cross-device link".
- **Fresh building blocks.** The image moves to Alpine 3.25, golang.org/x/crypto to 0.60.0, go-oidc to 3.22.0, modernc.org/sqlite to 1.64.0, afero to 1.16.1, go-systemd to 22.8.0, the MCP Go SDK to 1.9.1 and coder/websocket to 1.8.16, with minor updates for the web interface.

## 🐛 Fixed

- **The play button of a song reads at once.** Its symbol stayed pale until the pointer came over it.
- **Office add-ins start in files opened from the app.** PowerPoint and the other Office programs inherited settings from the app's own window that kept their add-ins from starting.
- **SVG files show their drawing on the card** instead of a picture symbol.
- **Administrator rights for folders you cannot open.** Copying or moving a folder with a sub-folder that only an administrator may list kept offering administrator rights without Windows ever asking. The app asks Windows once and copies the folder. If administrator rights cannot reach a file either, it says so.
- **Folders another program holds open.** When a program keeps something inside a folder open, as the NVIDIA app does with a folder in Videos, deleting the folder used to ask for administrator rights that could not help. The app now says that another program has it open.
- **Office and Adobe files that cannot be shown** get a short note instead of the hex view, and the preview knows again how many pages a document has.
- **TIFF files show in the preview** again, in the quick look window too. Camera pictures of 100 MB and more get a preview and a thumbnail as well, because the app goes by the number of pixels, not the file size. Print files in CMYK, scans with fax or JPEG compression and stitched panoramas of up to 260 megapixels are drawn by ffmpeg.
- **The quick look window keeps the size you give it.** Pulling its edge no longer makes it jump back.
- **The first quick look after a start shows in front.** It opened behind the main window until that was clicked.
- **Ctrl+click keeps the first file.** Clicking one file and then Ctrl+clicking another marks both.
- **PDF previews on older Linux systems.** The mutool that comes with the AppImage was built on too new a system and did not start on Ubuntu 22.04 and other systems of its age. It is now built there.
- **Office documents close when the sign-in behind them ends.** A document open in OnlyOffice, Euro-Office or Collabora could still be read and saved through its link for up to a day after its account was blocked or signed out. The link ends with the session it was opened from, so signing out, signing out everywhere, a new password or a block closes the document right away. Opening one takes a sign-in in the browser, so an API token can't.
- **A search finds files in folders that another program made.** The quick scan looked only into folders the index already knew, so a folder that a downloader created, such as a new season folder, stayed empty in the index until the next full scan, and a saved search for `*.mkv` found nothing in it. The same happened to folders the index held empty across a restart. The quick scan reads such folders with everything inside, and the first one after a start reads every folder the index holds empty.
- **A search shows a file at its own size.** With sizes counted as the space files take on disk, which is the default, a search listed a 1000-byte file as 4 KB while its folder showed 1000 bytes. Folders still add up the space on disk.
- **Disk usage counts folders kept out of the index.** A folder that a source's rules keep out of the index but leave open to view, such as appdata, was missing from the disk usage of the folder above it, so a share like that came out empty. Disk usage reads such folders from the disk. Search still looks only at the index.
- **Copying works over plain http.** Browsers hand out their clipboard only to pages opened over https, and CannonCommander is mostly opened by its address on the local network. There the terminal's Ctrl+C copied nothing, and Copy internal link said the link was copied when it wasn't. Both copy the way the other copy buttons do, and the message about the link only shows when the copy worked.
- **The name column can be dragged wider and narrower.** Every other column could be resized, but the name only filled what the others left. A dragged name keeps its own width, the last column fills the rest of the row, and a name wider than the panel scrolls the list sideways. Thanks to @lcostianis for the report ([#75](https://github.com/junkerderprovinz/cannoncommander/issues/75)).
- **The remotes show up as Remotes in the folder tree** ([#90](https://github.com/junkerderprovinz/cannoncommander/issues/90)). The config that comes with the container named that source in German, so English users saw "Fernziele" at the bottom of the folder tree. New installs get Remotes, and an existing config that still says Fernziele reads as Remotes too. A name you gave the source yourself under Settings › Sources stays as it is. Thanks to @JGrantman for the report.
- **CannonCommander starts in an unprivileged LXC on Proxmox.** With /config on a Proxmox volume, the start halted at the volume's own lost+found folder, which belongs to the host. And the server, running as PUID, wasn't allowed to open port 80, because an LXC keeps ports below 1024 for root. The lost+found folder is left alone, and the server keeps the one right it needs for port 80.
- **Remote storage mounts on a host that keeps `/dev/fuse` for root.** On a QNAP, for one, a remote did not mount once `PUID` was set, because the user CannonCommander runs as could not open the device.
- **Remote storage mounts on a host with Ubuntu 24.04.** Ubuntu's AppArmor profile for `fusermount3` lets FUSE mount only below a few folders, and the remotes lay outside them, so not a single remote mounted. Inside the container they live below `/media/remotes`, and `/remotes` points there, so your sources stay as they are.
- **The version numbers under Settings › Info are readable in the light theme.** With a light accent such as the default yellow they stood at 1.6:1 on white.
- **A disabled button stays grey.** A disabled accent button took the accent's hover and looked as if it could be pressed, and in a Windows contrast theme it lost its grey.
- **The busy ring shows in a Windows contrast theme.** The ring that turns while CannonCommander looks for an office server was drawn with gradients, which a contrast theme drops, so it vanished.

## 🌐 Translations

- **The office finder and the empty password and two-factor cards** in English and German.

## v1.4.0 (2026-11-23)

CannonCommander signs you in a new way. Sign-in services such as Pocket ID are set up right in the app, a password is always optional, and every part of the app works before you set one.

## ✨ Added

- **Sign-in services in the app.** Admins add a service such as Pocket ID under Settings, pick the role its newcomers get and test it before it lets anyone in. A service that passed its test closes CannonCommander to strangers the way a password does.
- **The service from config.yaml gets a name and a logo.** `name` and `provider` under `auth.methods.oidc` decide what the button says and which logo it wears. `caFile` lets CannonCommander trust a provider whose certificate comes from a CA of its own.

## 🎨 Design

- **The installer follows PommelPorter 1.2.6.**

## ⚡ Improved

- **Everything works without a password.** MCP keys can be made from any address and cloud assistants sign in through OAuth while CannonCommander is open. What was made in that time, such as MCP keys, OAuth clients and API tokens, stops working as soon as it asks for a sign-in, whichever way it closed.
- **A password of any length.** There is no minimum any more. Under 12 characters the page tells you the password is short and takes it all the same, and `auth.methods.password.minLength` moves that hint. Share links take a password of any length too.
- **No start password.** The first start writes no password into the log. CannonCommander opens, and you set a password when you want one.
- **Stay signed in for 30 days.** Every session lasts 30 days and ends after 7 days without a visit, so the Stay signed in choice is gone.
- **Wrong passwords slow down instead of locking out.** After five wrong passwords for a name, each further try waits a little longer, up to a minute, in the browser and from WebDAV alike. An address that keeps guessing waits up to 15 minutes. A share link takes ten wrong passwords an hour from all addresses together before it slows down, and an IPv6 network counts as one visitor.
- **A reset starts clean.** Resetting a password through the log ends every session and API token of that account.
- **WebDAV follows the new sign-in.** A WebDAV client signs in with your password or an API token. An account with two-factor sign-in or from a sign-in service uses an API token.
- **Fewer switches.** Lock password and Require password change are gone from the user settings. `auth.methods.password.enforcedOtp` has no effect, since each account turns on two-factor sign-in for itself.
- **A page that fails to load tries again.** A part of the interface that does not load is fetched once more, and if that fails too, a Try again button takes its place.

## 🐛 Fixed

- **No old tile behind the logo on Windows.** A shortcut from CannonCommander 1.0 could keep the logo on its old white tile, because Windows held on to the icon it read back then. Each new version now tells Windows once that the program changed, and an update brings the matching uninstaller along. The icons are drawn from the logo at every size, so the frame stays sharp down to 16 pixels.

## v1.3.0 (2026-11-21)

A folder that takes its time says so, renaming happens in the row, and copying, moving and deleting get calmer windows with a speed graph and both versions of a conflict side by side. The remote picker follows GlimStone 4.8.1, and the download buttons say which machine each build is for.

## ✨ Added

- **A running job shows its speed.** The copy, move and delete windows show the name, the share done and a thick bar, with small file icons flying from source to target, each showing the type of the file on its way. More details at the bottom left opens the window into a graph of the speed over the whole job, with the speed, the time left and the size on one line below it and the file being worked on. Point at the graph for the speed at any moment. The window remembers which way you like it, and Keep this window open when done sits right above the buttons there.
- **Hard link has its own entry.** Right-click a file and choose Hard link for a second name of the same file in another folder on the same disk. It takes no extra space. Dragging with Alt still makes a link.
- **A folder that takes its time says so.** When a large folder or a slow share needs more than a moment, its panel dims the rows on screen and shows a large Opening in the middle of the list, so you can tell it is working. Open another folder in the meantime and that one wins, even if the first answers later.
- **Copy, move and delete windows stay with their job.** After you confirm, the window shows the running job with its progress until it is done, and closes by itself when it went well. Tick Keep this window open when done to read the result first. An error always keeps it open, and In the background sends it away while the job goes on in Jobs.
- **Drag with a key to choose what happens.** While you drag files or folders onto a folder, Ctrl copies, Shift moves and Alt makes a link, and on a Mac Option, Command and both together do the same. A badge beside the pointer says what the drop will do and changes with the keys until you let go. Without a key a drag still copies, and a folder under the drag only lights up instead of opening.
- **A welcome window greets your first visit.** The logo arrives with a small kick of its cannons, and you pick One window or Two windows from two cards, each with a little sketch of its layout at work. The pick takes effect behind the window straight away, and the arrow keys and Enter work as well. Help, Welcome window brings it back any time. The two ways go by these names everywhere now, in the View menu and in the settings too.

## 🎨 Design

- **GlimStone 4.8.1.** The tile for any other S3 store is called Custom S3 and stands last among the object stores, and a search for S3 compatible still finds it. Linkbox goes by its new name TeleBox, and Gofile, TeleBox, OpenDrive and Synology C2 wear their logos. A window keeps its buttons on one row at the bottom. In the list of remotes, a row's buttons stand out from the groove they sit in, its badges sit at the end of the name line, and a logo with the name written out takes the tile's full width.
- **The download buttons name the architecture.** Windows, Linux and the AppImage say amd64 or ARM, the AppImage comes before the Flatpak, and the macOS button in the app says Apple and Intel, as the README does.
- **Selected rows are tinted instead of framed.** A selected file or folder gets a soft wash of your accent colour behind the whole row, so its name, size and date read as before. The row the arrow keys move from is tinted a little more strongly in the active panel, and the folder tree, the column view and the bookmarks show their selection the same way, without any frame.
- **Calmer copy, move and delete windows.** Each asks one question, such as Copy? or Move to the trash?, with what goes where below it and the target to change. Names that already exist in the target are asked about when the job meets them, so there is no question up front and no switch for the way of copying.
- **A conflict shows both versions.** The version you bring and the one in the target stand side by side as cards, pictures with a preview from the server and other files with their icon. What is newer or larger is marked, and the buttons to decide stay at the bottom.
- **A job's end looks the same.** Done, done with errors and cancelled keep the same window, with Open target after a copy or move and Retry after an error or a cancel.
- **The installer follows PommelPorter 1.2.5.**

## ⚡ Improved

- **Rename right in the row.** F2, the shortcut menu and the toolbar turn the name into a field where it stands, with the part before the extension selected, in the browser as in the desktop app. Enter or a click elsewhere keeps the new name, Escape keeps the old one. The field has neither a border nor a ground of its own, the selected name and the caret show where you type. A name that is taken or not allowed says why under the field, and what you typed stays. Several selected entries still open the window for renaming many at once.
- **A conflict takes one click.** The conflict window shows one name at a time, with a red badge beside it saying it is already in the target, and Replace, Skip and Keep both as buttons at the bottom. A click moves on to the next name. The buttons wear clearer glyphs, two arrows in a circle for Replace and an arrow ahead for Skip, here and in the copy and unpack windows. Tick Use for all and one click answers every name left, with Replace only newer as a fourth button.
- **Going back keeps your place.** Going up or back out of a folder, by key, mouse button or the path, puts the cursor on the folder you came from, or on the entry it stood on before, and scrolls it into view.
- **The trash folder stays out of sight.** CannonCommander's own `.cc-trash` folder stays out of every list, tree and search, even with hidden files shown, and the number of entries a folder shows leaves it out too. Typing its path opens the Trash instead.
- **Owners, permissions and times always come along.** A copy or move keeps the owner, permissions and modification time of every file and folder, so shares, backups and media scanners see the dates they expect. The switch for it is gone from the copy window. A target that cannot take a file's time, such as some network or cloud mounts, no longer stops the copy.

## 🐛 Fixed

- **The mouse's back and forward buttons move the panel you are in,** the one under the pointer, or else the active one. They moved the panel you had browsed in last, even after you switched to the other.
- **The conflict window shows no stray scroll bar.** The answer buttons of a row slid past the right edge, so only a sliver of the first one showed, and it looked like a scroll bar.
- **The window buttons of the desktop app no longer hang over the head.** On Windows and Linux, minimise, maximise and close hung over the menu, Settings and the account button. They sit at the end of the head now, right after the account button with the head's usual gap, and the free space of the head moves the window.
- **The folder tree stays put while a copy or move runs.** Each change the job made emptied the folder's branch for a moment until it was read again, so the folders below jumped up and back. The tree keeps its rows and swaps in the new ones when they arrive.
- **A cancelled copy no longer gets in the way of the same copy.** Started again with the same files and target, a cancelled or failed copy or move picks up where it stopped, and what it had already copied no longer turns up as conflicts.
- **The desktop app's first start keeps the layout you pick.** Picking one window changed the keys and the clicks but left both panels on screen. It shows one now, at once and after a restart.

## 🌐 Translations

- **Custom S3, the macOS button, the note on a folder that is opening, the conflict counter, the drag badge, the new job windows, the speed graph and Hard link** speak all 42 languages.

## v1.2.0 (2026-11-20)

CannonCommander shows every drive with its history, colours the treemap by file type or age, and keeps what the server no longer uses in a storeroom before anything goes. Linux gets an AppImage.

## ✨ Added

- **A Drives tab in Disk usage.** Every pool and disk shows how full it is, its temperature, its state and the last parity check or scrub, with a chart of the past weeks and a guess at when it will be full. CannonCommander only reads what the server already knows, so a sleeping disk stays asleep and shows the values it had when it fell asleep.
- **The treemap takes colour.** The Tiles view colours each folder by the kind of file it holds most, such as video, photos or music, or by how old most of it is, with the legend in a row of its own. It opens on file type.
- **A storeroom for what the server no longer uses.** Admins get a Storeroom tab in Disk usage. It finds templates without a container, compose stacks nothing runs, appdata folders nothing uses, stopped containers nothing manages, and networks and volumes nobody holds. Clear away moves them into a hidden storeroom, Bring back puts them where they were, and only Remove for good deletes. Before anything happens, the tab says what each step will do.
- **The storeroom leaves alone what might still belong to something.** A stack counts as unused once no container, running or stopped, belongs to it and it has gone 30 days unchanged. An appdata folder stays while a container, a template or a stack goes by its name or a compose file points at it. Images and the build cache go straight away, since they can be downloaded again, and only images a registry can send again are offered. An image with two names loses each name before it goes.
- **The Unraid template offers the Docker socket and two writable folders for the storeroom,** one for the Docker templates and one for the compose stacks. They stay empty until you fill them in, and the rest of the flash drive stays read-only. The container's user reaches the socket without any setup of its own.
- **An AppImage for Linux,** on amd64 and arm64, beside the installer and the Flatpak. It updates itself like the other downloads.
- **RustFS, Silo, Versity and JuiceFS's S3 gateway as remotes,** beside Garage, SeaweedFS and MinIO, each with its logo. The address field of these stores shows the port their Unraid template uses, such as `http://tower:9000`.
- **No sign-in until you want one.** A fresh install opens right away as the admin, with no password to dig out of the log. Set one under **Settings > Account & security** and from then on everyone signs in. Removing it there opens CannonCommander again, as long as no other account has one. Installs that already have a password keep it. Thanks to @kfoxton, whose report about the lost first password got this going. ([#39](https://github.com/junkerderprovinz/cannoncommander/issues/39))
- **A documentation site** at [junkerderprovinz.github.io/cannoncommander](https://junkerderprovinz.github.io/cannoncommander/), with short guides and a screenshot for each step. The handbook in the app opens it.

## 🎨 Design

- **GlimStone 4.7.0 and its picker.** Adding a remote opens GlimStone's picker window: the providers in their groups under a search that is open from the start, the arrow keys across the tiles, and Escape that empties the search before it closes the window. The providers come from GlimStone's shared catalog, with the same names, groups and logos as in the other apps, and remotes built on another remote, such as an encrypted one, have a group of their own. A picked tile brings its fields into the same window, where a long form scrolls, and Test keeps its label while it runs, then turns green or red. Whatever the pointer is over lights up in the same soft shade of your accent colour, and the keyboard's focus ring stands out on every background.
- **Each remote is one connection row** with its logo on a tile, what it is and where it is mounted, and Mount or Unmount, Test, Edit and Remove at the end. Test checks the connection right from the list and turns green or red.
- **What the cannon hits cracks like a pane.** Thin wedges break off where the ball strikes and larger pieces further out, and the splinters slow down in the air as they turn and fall. The blast is the same at every motion level, and with motion turned off the cannon does not fire.
- **The line between two list columns is one thin line in the border colour,** shown on every edge while the pointer is over the header row.
- **The tree's arrows light up on their own.** The arrow that opens a folder takes your accent under the pointer, without the extra circle behind it.
- **The badges beside a name wear one quieter grey.** Cache, tags and the archive badge share the same neutral pill and stand a step back from the name. Faults and warnings keep their colours.
- **The installer follows PommelPorter 1.2.4.**

## ⚡ Improved

- **Every line between two list columns can be dragged,** and it moves just that line: one column gains what the other gives up. The grip covers the whole gap, so a press a little beside the line still catches it.
- **The name stays the first column** when you drag the others around, as in most file managers.
- **A file without an extension opens as text when it holds text,** such as an nfo file. It went to the hex view before, and F4 refused it.
- **Help goes to Discord.** The Help card in **Settings > Info** offers GitHub and the CannonCommander Discord server in place of the mail button.
- **The GlimStone version opens GlimStone's newest release,** so the number always leads to notes that exist.
- **The libraries CannonCommander builds on are up to date,** Go's crypto and network packages among them.

## 🐛 Fixed

- **Renaming selects a file's name up to its extension and a folder's whole name.** The rename window cut every name at its last dot, so "Mr. Robot (2015)" kept only "Mr".
- **The trash never deletes through a link.** When the trash folder at the top of a share had been swapped for a link to another folder, removing an entry, by hand or after its days ran out, deleted the files behind the link. The trash refuses such an entry and leaves everything where it is.
- **The Apps page links Unraid to Community Applications,** where CannonCommander is listed, instead of calling it coming soon.
- **The Linux desktop app refuses a broken character code in the icon theme's name.** An escape beyond the last Unicode character or a surrogate turned into a replacement character. Such a name counts as malformed and is skipped like any other.
- **The Windows installer takes a folder with spaces after `/D=`.** Deployment tools pass it without quotes, and the installer cut it at the first space, so `C:\Program Files\CannonCommander` became `C:\Program`.

## 🌐 Translations

- **The drives, the storeroom with its stacks, the treemap's colours, the picker's clear button and its group for remotes built on another remote** speak all 42 languages, and the Help sentence uses GlimStone's words in every one of them.

## v1.1.0 (2026-11-12)

The desktop app brings its own helpers, draws its own title bar and keeps its console windows to itself.

## ✨ Added

- **The desktop app brings ffmpeg, 7-Zip and MuPDF along.** The installer fetches them on Windows and Linux, the Mac app has them inside, and they update together with the app. Thumbnails, videos, 7z archives and PDF pages work without installing anything else. Settings > Info shows the versions and fetches a missing one.
- **Windows on ARM gets an installer of its own.**
- **The container packs RAR archives** on amd64. It carries RARLAB's rar, licence included. Reading and unpacking RAR works everywhere, as before.
- **An OLED switch right under the theme puts the dark look on true black,** for OLED and AMOLED screens. While Light is chosen it stays where it is and says why, and every browser keeps its own choice.

## 🎨 Design

- **On Windows and Linux the window draws its own title bar** in the house style, with dragging, edge resizing and snapping as before. The Mac keeps its own.
- **The window, the taskbar and the installer show the logo on its own**, without the tile behind it.
- **The sign-in card writes "Name" and "Password" inside the fields,** in grey until the first key, as GlimStone draws it for every app.
- **The "Stay signed in" switch is gone from the sign-in card.** A sign-in lasts as long as your account sets under Account & security.
- **A struck-out shortcut explains itself in its tooltip** instead of a line under the row.

## ⚡ Improved

- **Windows comes as an installer only.** The portable download is gone, and copies already installed keep updating as before.
- **CannonCommander follows GlimStone 4.3.7.**
- **CannonCommander builds with Go 1.27.4**, which fixes a crash in Go's HTTP server (GO-2026-6859).

## 🐛 Fixed

- **No more console windows popping up on Windows.** Every helper the app started, down to one per thumbnail, opened a window of its own. Programs you start yourself, such as a batch file, still get theirs.
- **The container shows PDF pages.** It carried the MuPDF library, but not the program the page view calls.
- **The compose file lets rclone mount remote storage on Debian and Ubuntu hosts,** whose AppArmor profile refused FUSE mounts even with SYS_ADMIN.

## v1.0.0 (2026-11-10)

The first release of CannonCommander: a two-pane file manager for Unraid that runs in the browser, and a desktop app for Windows, macOS and Linux that can take over from Explorer and the Linux file manager. Both bring background jobs, a trash, the tools of Krusader and Total Commander, and on Unraid an eye on the cache, the array and sleeping disks.

## ✨ Added

### On the server and in the browser

- **Two panels with tabs**, a menu bar, a command search on Ctrl+K and the function keys of a commander: F3 views, F4 edits, F5 copies, F6 moves, F7 makes a folder, F8 deletes. The function key bar, browsing both panels in sync, window profiles and your own key bindings are in the View menu and the settings. Alt+Up, Ctrl+E, Ctrl+Tab and Ctrl+Shift+Tab work as in Explorer, Ctrl+N opens a new tab and Ctrl+Shift+N a new folder.
- **A Keyboard shortcuts tile** in the settings, right after File list, with every action grouped by menu and a search. Click a key and press the new combination. When it already belongs to another action, "Swap" trades the two keys, or "Replace" moves it over if the action had none, and Esc leaves everything as it was. Point at a row and a trash button frees its key, "Reset" brings back the key it came with, and "Reset everything" takes back all your own keys. At the top, under How it handles, the desktop app lets you choose between like a commander and as in Explorer, and everyone can switch on Vim keys for the editor. Keys the browser keeps for its tabs and windows are turned down in the browser with a short reason, and they work in the desktop app.
- **Copies, moves and deletes run as jobs** in the background, with speed, time left, pause, a speed limit and a rule for files that already exist. A copy can be checked against the original, and jobs carry on after a restart. A target that is the same file as its source is left alone and shows as skipped, and a copy whose disk goes away on the way stops with a clear message.
- **A trash on every share** and an undo for the last actions. Deleted files wait in the trash for 30 days unless you set another time.
- **Unraid in view.** Files still on the cache carry a badge, a filter shows only those, and the footer says whether a folder lives on the cache or the array. A copy warns before it wakes a sleeping disk or mixes a disk share with a user share, the parity check shows in the sidebar, and "Set permissions the Unraid way" hands files to nobody:users. Admins can gather a folder onto one disk or empty a disk onto the others. Settings > Sources lists the disks and pools, exclusive shares are indexed as folders of the user shares, and a pool or disk Unraid mounts later shows up without a restart.
- **Nine views per tab**: details with 89 columns to choose from, compact, list, content, columns, tiles, large tiles, a gallery and a drives view. Quick look opens on the space bar, and Ctrl+Q shows a preview in the other panel. Ctrl and the mouse wheel zoom a panel from the details up to the largest gallery.
- **A preview pane** beside the panels, under View > Preview pane, with the file's details below the picture.
- **Tools**: search by name, field or content with saved searches, folder compare and sync, file compare, duplicates, disk usage as a tree or a treemap, batch rename with patterns and templates, archives to pack, unpack and test (zip with AES, tar, 7z and rar to read), checksums, split and join, links, and properties with permissions.
- **A viewer and an editor** for pictures, video, audio, PDF, Markdown, text and code, Office files, e-books, 3D models, disk images and archives. OnlyOffice, Euro-Office and Collabora can edit Office files in the browser.
- **A proper editor for code and text.** It highlights 76 languages and loads each one only when a file needs it, and several files open in tabs. The status bar shows the line and column, the language, the encoding, the line endings and the indentation, and each of them is a picker, so a file can be saved in another encoding or read again in one. The habits of Notepad++ come along: duplicate, delete, move and sort lines, remove spaces at line ends, go to a line, and search with regular expressions.
- **A terminal for admins.** Type `cmd` or `bash` into the path field, or pick "Open terminal here", and a shell opens in that folder inside the container. It stays off until an admin switches it on under Settings > Integrations > Terminal. Each admin can have four open, a terminal closes after 30 minutes without input, and opening and closing it goes into the activity log.
- **An MCP server for AI assistants.** Assistants that speak MCP can browse, read and search your files at `/mcp` with the rights of the account whose key they hold. It stays off until you make a key under Settings > Integrations > MCP server, and a key only reads until you switch on writing for it with your password. Even then nothing is deleted for good, and every change can be undone. Each key keeps its own log and limits, and the card walks through the setup for 32 programs. ChatGPT and other web assistants sign in through OAuth on a server with sign-in, and the desktop app works with keys only.
- **Remote storage through rclone, picked by product.** You pick from 86 providers with their logos, sorted into Clouds, Object storage, and Servers and protocols, or search for one. The form comes from rclone's own options with the essentials first. The test writes nothing and says why when it fails, SFTP shows the server's key and holds the remote to it, and Google Drive and the like sign in through a guided row. Remotes are mounted below `/remotes` inside the container, and a Remotes card in the sidebar lists every one with its state, mounts it with a click and pins it to quick access.
- **Sharing** with links that carry a password, an expiry date and download or upload limits, for a single file or a collection, with a QR code and a message of your own for the visitors. A WebDAV server serves your files as a drive, with the same users and rules.
- **Users, groups and access rules** that hide a folder or make it read only, two-factor sign-in with recovery codes, passkeys, API tokens that can be read only, single sign-on through OIDC, and an activity log. A new API token or passkey asks for your password first. In a user's window under Settings > Users & groups, an admin sees that user's sessions, tokens and passkeys and can end them all with "End all access". "Stay signed in" renews itself once a day while you use it, and passkeys work on every server you open by its host name.
- **Settings that start with General and Appearance.** You can drag the tiles into your own order. The System tile backs up the settings to a file and restarts the service, the Apps tile shows the desktop app and the phone app to come, and Info names the version with a link to its release and looks for updates when you open it.
- **Colours and tags for files**, frequent folders, shortcuts and pictures for folders, and a link to [ArrowLoop](https://github.com/junkerderprovinz/arrowloop) that turns a pair of folders from the comparison into a recurring sync.
- **A container image** for amd64 and arm64 with ffmpeg, MuPDF, rclone and 7-Zip inside, and an Unraid template. It runs as nobody:users with Unraid's file permissions by default.
- **One release for both.** The container and the desktop app share the version and the release, and the container image carries none of the desktop app's parts, so it stays smaller and has less that can go wrong.

### The desktop app

- **A desktop app for Windows, macOS and Linux**: the same interface in a window of its own, on your own folders and drives, with nobody to sign in. Typing `cmd`, `powershell`, `pwsh`, `wt` or `terminal` into the path field opens your computer's terminal in that folder. It updates itself once a day, checks every download against the release's checksums and puts the new version in place for the next start. On Linux it also comes as a Flatpak for x64 and ARM, which your software centre keeps up to date.
- **Files open in their own programs.** Enter and a double click open a file with the program the system has for it, and F3 and the space bar still show it in CannonCommander. A program or a `.desktop` file asks "Start the program?" before it runs. "Open with" in the context menu lists the other programs that can take the file, with their icons and the default one on top, and "Choose another app" opens the system's own choice.
- **As in Explorer or like a commander?** The first start asks once. "As in Explorer" brings Explorer's keys (F5 refreshes, Alt+D goes to the path, Ctrl+Shift+C copies it, Backspace goes back, Alt+P shows the preview pane, Ctrl+D deletes) and selects with a click and a drawn rectangle. You can change it under Settings > Keyboard shortcuts > How it handles.
- **The computer's file manager, if you like.** Settings > General > Make it the default file manager, or the box in the installer, sends folders from Explorer, Win+E and other programs to CannonCommander, each in a new tab. On Windows CannonCommander then waits in the notification area, so a folder opens at once. On Linux it takes `inode/directory` and the FileManager1 service. Switched off or uninstalled, everything goes back as it was.
- **Paths as your system writes them**: `D:\Photos`, `%USERPROFILE%`, `~` and `file://` links all work in the path field, and Home leads to your personal folder.
- **F4 in the program you like.** Settings > General > Editor for F4 opens text files in Notepad, VS Code, Kate or any other program. The built-in editor stays a click away in each file's menu.
- **Rename in the row** with F2 or a slow second click. The name is selected without its extension, Enter or a click elsewhere keeps it, and Esc leaves it as it was.
- **The system's trash.** Deleting puts files into the Windows Recycle Bin or the Linux trash, and the trash page shows and restores them with the place they came from. A drive without a trash asks before it deletes for good. Files from CannonCommander's own trash move over on the first start and keep their origin and date.
- **Administrator rights when the system asks for them.** When a copy, move, delete, restore or undo is refused, CannonCommander asks "Administrator rights needed" and carries on through Windows' prompt or your Linux password after you press "Continue". The helper that runs with those rights can do only these few things, follows no links and talks to CannonCommander alone, over a private channel.
- **Hidden files as Windows sees them.** On Windows a file is hidden by its attribute, so dot files show, and View > Show protected system files brings back the rest. On Linux the `.hidden` file counts as well. The Attributes column shows Explorer's letters, and Properties sets Read-only, Hidden and Ready for archiving and shows the owner.
- **Shortcuts and templates.** `.lnk` and `.desktop` files lead to their target, and a `.url` file opens its address in the browser. "Create shortcut" makes a new one, and junctions show as links to folders. "New" offers the templates Windows or your Linux desktop keeps for new files.
- **Cloud files stay in the cloud.** Files that live online only, as in OneDrive, carry a badge, and "Always keep on this device" and "Free up space" are in the context menu. CannonCommander never downloads such a file for a thumbnail, tags, a checksum or the search.
- **Big folders open quickly.** On Windows a folder of 50,000 files lists in about a quarter of a second and follows changes as they happen. Folders carry the names Explorer gives them, such as Documents and Pictures, renaming by case alone works, also on FAT and exFAT sticks, and a name Windows refuses gets a clear message. 7-Zip and WinRAR are found where their installers put them.
- **Copy, paste and drag with other programs.** Files copied in Explorer or a Linux file manager paste into a panel, and files copied in CannonCommander paste elsewhere. You can drag files in from other programs and out to Explorer, the desktop or an editor. Shift moves, Ctrl copies, and without a key a drag moves on the same drive and copies to another, as in Explorer. Rows from several folders, as a search shows them, go along too.
- **Drives that come and go.** A drive you plug in says so with an "Open" button, Eject is next to removable drives, and a panel on a drive that was pulled steps back to This PC with a note. Drives carry the names Explorer gives them, such as "Windows (C:)". On Linux the list shows the drives Nautilus shows, without the snaps, and a drive that is not mounted yet mounts with a click.
- **Places in the sidebar**: Home, Desktop, Documents, Downloads, Pictures, Music and Videos, the folders you pinned to quick access, the recently visited ones and the drives.
- **The network without a detour.** `\\server\share` opens directly, `\\server` lists its shares, and on Linux the shares GNOME's gvfs mounted are there as well, under the names Nautilus gives them. Remote storage through rclone is part of the server in the container, so the desktop app leaves the Remotes tile out.
- **All of Linux in one place.** On Linux the desktop app has one source at `/` and starts in your home folder, and the index only covers home, so it stays small.
- **The system's own context menu.** "Show more options" at the end of CannonCommander's menu opens the menu Windows would show, with every entry other programs put there, and Shift+right-click or Shift+F10 open it straight away. On Linux the menu offers the actions of Dolphin, Nemo, Nautilus and Thunar. A program offers "Run as administrator" too.
- **A Context menu tile in the settings.** Settings > Context menu hides the entries you never use and moves CannonCommander's own ones up or down within their group, for files and folders and for the empty space next to them. Below it you can hide entries of other programs once CannonCommander has seen them in the system menu, and "Original menu" brings everything back.
- **Windows' own properties.** Properties has a "Windows properties" button for security, details and previous versions in the Windows dialog. On Linux, "Properties in the file manager" opens your desktop's dialog.
- **Icons and thumbnails from the system.** Programs and shortcuts show their own icon, and Settings > Appearance > System icons shows the system's icons throughout the list. Where CannonCommander draws no thumbnail of its own, the system's one fills in. On Linux the system's thumbnailers run in a sandbox. Where Ubuntu keeps that sandbox closed, the thumbnail cache steps in, and Settings > Appearance > Turn on system thumbnails asks for your password and puts the small AppArmor rule in place that opens it. After a restart, which CannonCommander offers right then, it draws the thumbnails itself.

## 🎨 Design

- **The look is [GlimStone](https://github.com/junkerderprovinz/glimstone) 4.2.8**, shared with BombVault, KnightLoader and ArrowLoop: light and dark, your own accent colour or a rainbow, corner shapes, motion levels and labels as text, symbols or both. The theme follows your system until you pick one, and the sign-in page is GlimStone's sign-in card.
- **A logo of its own**, a cannon, in the head, on the share page and in every icon.
- **Motion that follows your motion level.** Menus drop open, windows rise into place, the rows of a folder swing in and buttons give way when you press them. A copy sends lights across to the other panel, deleted rows fall into the trash and a finished job throws sparks. Subtle keeps it calm, Wild livens it up, Storm makes it stormy, and Off holds everything still. There are a few surprises to find, too.
- **A tidy head**: one family of buttons, the settings with their gear, and the jobs in the avatar menu with a badge that counts the running ones. Every menu entry and command has a glyph, and the panels reach down to the bottom edge when the function key bar is off.
- **Things you drag make room.** Settings tiles and jobs move aside while you carry one to its new place.
- **Dropdowns and the language picker look as they do in BombVault.**
- **Works on the phone** too, with a menu button and a bar at the bottom. It installs as an app and takes files shared from other apps.

## 🌐 Translations

- **42 languages**, each in a file of its own, with the plural forms of each language and right to left for Arabic, Hebrew and Persian. The words of the search line and the field names follow your language too.

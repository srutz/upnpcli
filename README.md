# upnpcli

A terminal app to find and control the UPnP devices on your network, built with [Ink](https://github.com/vadimdemedes/ink).

It currently finds devices, shows their details, lets you choose favorite devices for movies, music, photos and your media server, and keeps a searchable library of the music on your computer. It can play that music on the speakers and TVs on your network. Browsing media servers is not implemented yet.

## Running

Requires Node.js 22.1 or newer. Runs on Linux, macOS and Windows.

```sh
npm install
npm run build
npm start
```

To install it as a `upnpcli` command, run this after building:

```sh
npm install -g .
```

### Keys

| Key | Action |
| --- | --- |
| `↑` `↓` or `k` `j` | Move |
| `Home` `End` | First / last entry |
| `Enter` | Select |
| `Esc` or `←` | Back |
| `r` | Rescan the network, or the music folders in the media library |
| `Tab` | Go to the player controls while music plays |
| `p` | Pause or resume the music |
| `s` | Stop the music |
| `q` | Quit |

While you type a folder or a search, letters are text rather than shortcuts; `Esc` goes back and `Ctrl+U` clears the line.

### Media library

Choose **Media library → Add folder…** and type or paste a path (`Tab` completes it). The folder and its subfolders are scanned for audio files, again on every start. **Find music folders** searches your home folder and other mounted drives for you. It lists folders that contain audio files; press `Enter` on the ones you want in the library.

Select a folder to remove it from the library; your files are never changed.

**Search music** finds tracks whose path inside the library folder contains all the words you type, in any order. It uses file and folder names, not the tags inside the files. Hidden files and folders are skipped.

### Playing music

Open a track in **Search music** and choose a device to play it on. Your favorite music device is listed first. One track plays at a time.

While something plays, the player controls are shown at the bottom. Press `Tab` to use them, also from the search, and `Tab` or `Esc` to leave them again:

| Key | Action |
| --- | --- |
| `Space` | Pause or resume |
| `←` `→` | Back / forward 10 seconds |
| `↑` `↓` | Volume |
| `s` | Stop |

The device streams the file from your computer, so the music stops when you quit upnpcli, and a firewall must not block incoming connections from your network to Node.js. Files are sent as they are: whether a format plays depends on the device.

### Controlling a device

Open a player under **Devices** to see what it is doing and to play, pause, stop or change its volume (also with `+` and `-`). This works no matter which app started the playback.

### Settings

Favorites and music folders are stored in:

- Linux and macOS: `~/.config/upnpcli/settings.json`
- Windows: `%APPDATA%\upnpcli\settings.json`

If `XDG_CONFIG_HOME` is set, `$XDG_CONFIG_HOME/upnpcli/settings.json` is used instead.

### No devices found?

- Your computer must be on the same network as the devices. Guest Wi-Fi and VPNs often block discovery.
- macOS: allow your terminal app under System Settings → Privacy & Security → Local Network.
- Windows: allow Node.js through the firewall on private networks, and set your network to "Private".
- Devices sometimes miss a scan. Press `r` to try again.

## Development

```sh
npm install
npm run dev
```

| Script | Purpose |
| --- | --- |
| `npm run dev` | Run from source, without building |
| `npm run build` | Compile to `dist/` |
| `npm run check` | Type check |
| `npm run lint` | Lint with Biome |
| `npm run format` | Format the source |
| `npm run fix` | Format, sort imports and apply safe lint fixes |

### Layout

| Path | Contents |
| --- | --- |
| `src/index.tsx` | Entry point |
| `src/settings.ts` | Loading and saving settings |
| `src/library/` | Adding, scanning and searching music folders |
| `src/player/` | Playing local tracks: file server and playback state |
| `src/upnp/avtransport.ts` | Playback control of a device |
| `src/upnp/discovery.ts` | Finding devices (SSDP) |
| `src/upnp/description.ts` | Fetching and parsing device descriptions |
| `src/ui/` | Screens and components |

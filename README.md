# upnpcli

![Demo of upnpcli: searching music, playing it on a device and browsing internet radio](docs/upnpcli.gif)

A terminal app to find and control the UPnP devices on your network, built with [Ink](https://github.com/vadimdemedes/ink).

It currently finds devices, shows their details, lets you choose favorite devices for movies, music, photos and your media server, and keeps a searchable library of the music on your computer. It can play that music, and internet radio, on the speakers and TVs on your network. Browsing media servers is not implemented yet.

You probably already own something to play on: Sonos speakers, many smart TVs, and many network speakers, AV receivers and streaming boxes are UPnP renderers out of the box. Software renderers such as [gmediarender](https://github.com/hzeller/gmrender-resurrect) turn a computer or Raspberry Pi into one.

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
| `PgUp` `PgDn` | Move one page |
| `Home` `End` | First / last entry |
| `Enter` | Select |
| `Esc` or `←` | Back (only `Esc` while a track plays) |
| `←` `→` | Skip back / forward 15 seconds while a track plays, also from the search |
| `r` | Rescan the network, or the music folders in the media library |
| `Tab` | Go to the player controls |
| `p` | Pause or resume the music |
| `s` | Stop the music |
| `b` | Loudness: normal, 1, 2, 3 |
| `q` | Quit |

While you type a folder or a search, letters are text rather than shortcuts; `Esc` goes back and `Ctrl+U` clears the line.

### Media library

Choose **Media library → Add folder…** and type or paste a path (`Tab` completes it). The folder and its subfolders are scanned for audio files, again on every start. **Find music folders** searches your home folder and other mounted drives for you. It lists folders that contain audio files; press `Enter` on the ones you want in the library.

Select a folder to remove it from the library; your files are never changed.

**Search music** finds tracks whose path inside the library folder contains all the words you type, in any order. It uses file and folder names, not the tags inside the files. Hidden files and folders are skipped. Track lengths are shown if [ffmpeg](https://ffmpeg.org) (with `ffprobe`) is in your `PATH`.

Separate terms with commas to find tracks that match any of them, and put `!` before a term to exclude it:

| Search | Finds |
| --- | --- |
| `queen live` | Tracks with both words |
| `queen !live` | Tracks with "queen" but not "live" |
| `queen, pink floyd` | Tracks with "queen", or with both "pink" and "floyd" |
| `queen, abba, !live` | Tracks with "queen" or "abba", but none with "live" |

### Playing music

Open a track in **Search music** and choose a device to play it on. Your favorite music device is listed first. One track plays at a time.

The player controls are always shown at the top of the screen; **Settings → Player position** moves them to the bottom. While upnpcli plays nothing, they show and control the device it played on last, or else your favorite music device, even if another app started the playback. They get the keyboard when you start a track or station. Otherwise press `Tab` to use them, also from the search, and `Tab` or `Esc` to leave them again:

| Key | Action |
| --- | --- |
| `Space` | Pause or resume; when stopped, play the last track or station again |
| `←` `→` | Back / forward 15 seconds |
| `↑` `↓` | Volume |
| `s` | Stop |

`Ctrl`+`P` / `Ctrl`+`N` turn the volume up / down from any screen, even while you type in a search, without pressing `Tab` first.

The device streams the file from your computer, so the music stops when you quit upnpcli, and a firewall must not block incoming connections from your network to Node.js. Files are sent as they are, unless loudness is on: whether a format plays depends on the device.

### Internet radio

**Internet radio** lists popular stations; type to search by name or genre. Open a station to play it on a device or to save it. To add a station that is not listed, paste the address of its stream or of its `.m3u` or `.pls` playlist into the search. Your saved stations are marked with ★ and listed first.

Stations come from the community directory [Radio Browser](https://www.radio-browser.info), which receives your searches. The stream is relayed by your computer, so devices that can't play from HTTPS addresses work too, but the radio stops when you quit upnpcli. Pausing disconnects from the station; resuming continues with the live program. Stations that only offer HLS are not listed.

### Equalizer

Turn on **Settings → Show equalizer** to see moving bars above the player controls, from low to high tones. It only shows the sound and doesn't change it. It needs [ffmpeg](https://ffmpeg.org) in your `PATH` and a terminal with at least 24 rows. The bars are twice as high while you use the player controls, if the terminal has at least 28 rows.

The bars follow the position the device reports, so they can be slightly ahead or behind. They are shown only for music and radio played by upnpcli, not for playback started by another app.

### Loudness

Press `b` to switch between the normal sound and three levels with more bass and a little more treble, for the music and radio played by upnpcli. It is also under **Settings → Loudness**. While you type in a search, press `Tab` first. Music that is playing starts over at the same position, so there is a short gap. If it is paused, the change applies when you resume.

| Level | Bass (around and below 100 Hz) | Treble |
| --- | --- | --- |
| 1 | +5 dB | +2 dB |
| 2 | +9 dB | +3 dB |
| 3 | +13 dB | +4 dB |

Everything is turned down a bit first, to avoid distortion. The levels need [ffmpeg](https://ffmpeg.org) in your `PATH`, and send tracks as WAV and radio as MP3 instead of the original format. The sound settings of your devices are not changed, and the equalizer keeps showing the original sound.

### Controlling a device

Open a player under **Devices** to see what it is doing and to play, pause, stop or change its volume (also with `+` and `-`). This works no matter which app started the playback.

### Settings

Favorites, music folders, saved stations, the player position, the equalizer and the loudness are stored in:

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

## License

[BSD 3-Clause](LICENSE)

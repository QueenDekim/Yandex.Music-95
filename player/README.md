# Yandex.Music ’95

The React player takes its layout from [Spotify ’95, a Swift95 example](https://github.com/DimaMishchenko/swift95/tree/main/Examples/Spotify95). The Store credits [QueenDekim](https://github.com/QueenDekim) as author and [DimaMishchenko](https://github.com/DimaMishchenko) as coauthor. The [Swift95 license](public/LICENSE.txt) is included in the installed bundle.

The app icon is a low-resolution rendering of the [Yandex Music brand icon](https://yandex.ru/support/music/ru/content-requirements/visual).

Open the app in CLD/OS, choose **Sign in with Yandex**, then enter the displayed device code on Yandex ID. The CLD/OS backend stores the resulting Music OAuth credentials for your Linux account and restores them on your next visit. **Disconnect account** removes the saved credentials. **OAuth token** accepts an existing Music access token if you already have one.

Browse saved albums, playlists and liked tracks, or search for a track. Playback uses the audio that Yandex Music makes available to your account. The CLD/OS backend uses [yandex-music](https://github.com/MarshalX/yandex-music-api) to load the library and relay seekable audio.

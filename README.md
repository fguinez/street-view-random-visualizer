# street-view-random-visualizer
A Static Site Application for playing a game of guessing locations based on a list of Street View iframes.

This project is deployed at Vercel: [street-view-random-visualizer.vercel.app](https://street-view-random-visualizer.vercel.app/)

## How to play
1. Open "Ajustes y Carga de Datos" and paste one location per line, as `URL, Name`. The URL is the embed link (or the whole `<iframe>` tag) that Google Maps gives in Share > Embed a map.
2. Click "Mostrar Ubicación Aleatoria" to see a random location, and guess where it is.
3. Click "Revelar Nombre" to see the answer and add the location to the history.

Locations that share a name share its chance of being drawn. "Evitar repeticiones" skips the locations already revealed.

### Play with a score
Open "Partida con puntaje", write the players separated by commas, choose the number of rounds and click "Empezar partida". In each round everyone sees the same place and picks a name in turn, on the same device. The answer appears after the last pick, and each right one is worth a point.

- Each round offers four names from the list, or fewer if the list has fewer. A list with a single name can only be played without a score.
- Lines without a name are left out. If a URL has several names, the first one counts.
- Places are not repeated within a game, and the last one is never played because it could be guessed by elimination. The list can therefore limit the number of rounds. Short lists still make late rounds easier: once a place has been revealed, players can rule it out.
- The place's URL and the history are hidden until the answer. **Google's own label can still give the place away:** the game crops the top of the map, where the label usually is, but the label can still be seen in other parts of the map, in the map's own full screen, by opening the map in Google Maps, or with a screen reader. The browser's developer tools also show the URL.

### Share the list with a link
Open "Compartir la lista" and click "Copiar enlace". Whoever opens the link gets the same list. If they already have a list, the page asks before replacing it, and no game starts by itself.

- **Anyone with the link can read the names and the places.** The list is compressed inside the link, not encrypted.
- The list travels after the `#`, a part of the address that browsers do not send to the server. The page removes it from the address bar as soon as it reads it, but the browser's history may keep the original link.
- Lines with a Google API key (`key=...`) and lines without a valid URL are left out, and the page says how many.
- A link can have up to 2,000 characters, the limit of a Discord message without a subscription, which is the strictest among common messaging apps. That is about 15 locations; longer lists are refused.
- Both sides need a browser with the Compression Streams API: Chrome or Edge 80, Firefox 113, Safari 16.4, or later. Older ones show a message.

## Run it locally
There is nothing to install or build. Serve the folder and open http://localhost:8000:

```sh
python3 -m http.server 8000
```

An internet connection is needed for the maps, Tailwind, the font and the confetti.

## Run the tests
```sh
node --test tests/
```

They need Node.js and no other dependencies.

## What is stored in your browser
The list and the "Evitar repeticiones" setting are saved in `localStorage`, under the key `street-view-random-visualizer`, and restored on the next visit. They stay in that browser; the site has no server that receives them.

- **Not stored:** the history, which locations were already drawn, and the players and points of a game with a score. Reloading the page starts a new game.
- **Never stored:** lines that contain a Google API key (`key=...`). They work until you reload or close the page, so keep your own copy.

To erase everything, click "Borrar lista y ajustes" in the settings panel, or clear the site data in your browser.

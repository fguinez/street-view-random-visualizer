# street-view-random-visualizer
A Static Site Application for playing a game of guessing locations based on a list of Street View iframes.

This project is deployed at Vercel: [street-view-random-visualizer.vercel.app](https://street-view-random-visualizer.vercel.app/)

## How to play
1. Open "Ajustes y Carga de Datos" and paste one location per line, as `URL, Name`. The URL is the embed link (or the whole `<iframe>` tag) that Google Maps gives in Share > Embed a map.
2. Click "Mostrar Ubicación Aleatoria" to see a random location, and guess where it is.
3. Click "Revelar Nombre" to see the answer and add the location to the history.

Locations that share a name share its chance of being drawn. "Evitar repeticiones" skips the locations already revealed.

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

- **Not stored:** the history and which locations were already drawn. Reloading the page starts a new game.
- **Never stored:** lines that contain a Google API key (`key=...`). They work until you reload or close the page, so keep your own copy.

To erase everything, click "Borrar lista y ajustes" in the settings panel, or clear the site data in your browser.

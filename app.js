// Street View Random Visualizer - Main Application Logic

const UNNAMED_LOCATION_LABEL = 'Nombre no disponible';
const GOOGLE_MAPS_HOSTS = ['www.google.com', 'google.com', 'maps.google.com'];
const STORAGE_KEY = 'street-view-random-visualizer';
const MAX_GUESS_OPTIONS = 4;
const INITIAL_PLACEHOLDER = 'La ubicación aleatoria de Street View aparecerá aquí.';
const SHARE_PREFIX = '#lista=';
/** Discord's limit for a message without a subscription, the strictest among common messaging apps. */
const MAX_LINK_LENGTH = 2000;
/** Far above any realistic list that fits in a link; stops decompression bombs. */
const MAX_SHARED_BYTES = 64 * 1024;

class StreetViewApp {
    constructor() {
        // State variables
        this.currentLocationRealName = '';
        this.currentLocationFantasyName = '';
        this.currentLocationUrl = '';
        this.isCurrentLocationInHistory = false;
        this.locationHistory = [];
        this.avoidDuplicates = false;
        this.game = null;
        this.sharedList = null;
        this.hasUnsavedList = false;

        // Fantasy name generation data
        this.fantasyAdjectives = [
            'Mágico', 'Estelar', 'Antiguo', 'Secreto', 'Cósmico', 'Misterioso',
            'Silencioso', 'Radiante', 'Espectacular', 'Fantástico', 'Imponente',
            'Celestial', 'Galáctico', 'Etereo', 'Brillante', 'Oculto', 'Lejano', 
            'Increíble', 'Sublime', 'Épico', 'Inolvidable', 'Bello', 'Dulce',
            'Magnífico', 'Bonito', 'Majestuoso', 'Divino', 'Espléndido', 'Gran',
            'Hermoso', 'Maravilloso', 'Icónico', 'Precioso', 'Inmenso',
            'Acogedor',
        ];
        this.fantasyNouns = [
            'Valle', 'Bosque', 'Templo', 'Jardín', 'Cerro', 'Ciudad', 'Mirador', 
            'Puerto', 'Río', 'Cráter', 'Choclo', 'Enchufe', 'Celular', 'Parque',
            'Castillo', 'Laberinto', 'Desierto', 'Glaciar', 'Lugar', 'Paisaje',
            'Pantano', 'Camino', 'Volcán', 'Lago', 'Playa', 'Montaña', 'Pueblo',
            'Callejón', 'Sendero', 'Árbol', 'Cielo', 'Mar',
        ];
        this.emojis = [
            '✨', '🌌', '🌿', '🏰', '⛰️', '🏙️', '🔭', '🏝️', '🌊', '❄️', '🌋', '✈',
            '🌽', '🔌', '✉️', '📱', '🦄', '🌈', '🔮', '🗺️', '💎', '🔑', '🌵', '🚂',
            '🎨', '🌳', '🤩', '🤯', '📸', '🌟', '🌎',
        ];

        this.initializeElements();
        this.attachEventListeners();
        this.restoreSettings();
        this.openSharedLink();
    }

    initializeElements() {
        // DOM elements
        this.elements = {
            urlsTextarea: document.getElementById('urls'),
            listMessage: document.getElementById('listMessage'),
            clearSettingsButton: document.getElementById('clearSettingsButton'),
            randomButton: document.getElementById('randomButton'),
            streetViewFrame: document.getElementById('streetViewFrame'),
            placeholder: document.getElementById('placeholder'),
            streetViewContainer: document.getElementById('streetViewContainer'),
            showNameButton: document.getElementById('showNameButton'),
            nameDisplay: document.getElementById('nameDisplay'),
            selectedRealNameElement: document.getElementById('selectedRealName'),
            urlDisplayContainer: document.getElementById('urlDisplayContainer'),
            selectedUrlElement: document.getElementById('selectedUrl'),
            historyList: document.getElementById('historyList'),
            historySection: document.getElementById('historySection'),
            fullscreenButton: document.getElementById('fullscreenButton'),
            avoidDuplicatesToggle: document.getElementById('avoid-duplicates-toggle'),
            formHeader: document.getElementById('formHeader'),
            formContent: document.getElementById('formContent'),
            toggleArrow: document.getElementById('toggleArrow'),
            inputFormContainer: document.getElementById('inputFormContainer'),
            gameSetup: document.getElementById('gameSetup'),
            gameSetupForm: document.getElementById('gameSetupForm'),
            gameSetupMessage: document.getElementById('gameSetupMessage'),
            playersInput: document.getElementById('playersInput'),
            roundsInput: document.getElementById('roundsInput'),
            gameSetupSummary: document.getElementById('gameSetupSummary'),
            gamePanel: document.getElementById('gamePanel'),
            gameHeading: document.getElementById('gameHeading'),
            gameDetail: document.getElementById('gameDetail'),
            guessForm: document.getElementById('guessForm'),
            guessOptions: document.getElementById('guessOptions'),
            scoreTable: document.getElementById('scoreTable'),
            scoreHead: document.getElementById('scoreHead'),
            scoreRows: document.getElementById('scoreRows'),
            nextRoundButton: document.getElementById('nextRoundButton'),
            endGameButton: document.getElementById('endGameButton'),
            pageTitle: document.getElementById('pageTitle'),
            shareSetup: document.getElementById('shareSetup'),
            shareButton: document.getElementById('shareButton'),
            shareMessage: document.getElementById('shareMessage'),
            shareLinkField: document.getElementById('shareLinkField'),
            shareLink: document.getElementById('shareLink'),
            sharedList: document.getElementById('sharedList'),
            sharedListHeading: document.getElementById('sharedListHeading'),
            sharedListDetail: document.getElementById('sharedListDetail'),
            loadSharedListButton: document.getElementById('loadSharedListButton'),
            dismissSharedListButton: document.getElementById('dismissSharedListButton')
        };
    }

    attachEventListeners() {
        // Form collapse functionality with animation
        this.elements.formHeader.addEventListener('click', () => {
            this.toggleFormContent();
        });

        // Main functionality
        this.elements.randomButton.addEventListener('click', () => this.showRandomLocation());
        this.elements.showNameButton.addEventListener('click', () => this.revealLocationName());
        this.elements.fullscreenButton.addEventListener('click', () => this.toggleFullscreen());
        this.elements.avoidDuplicatesToggle.addEventListener('change', (event) => {
            this.avoidDuplicates = event.target.checked;
            if (!this.saveSettings({ avoidDuplicates: this.avoidDuplicates })) this.showSaveFailedMessage();
        });
        this.elements.urlsTextarea.addEventListener('input', () => {
            this.hideShareResult();
            this.saveList();
        });
        this.elements.clearSettingsButton.addEventListener('click', () => this.clearSettings());

        // Guess mode
        this.elements.gameSetupForm.addEventListener('submit', (event) => {
            event.preventDefault();
            this.startGame();
        });
        this.elements.guessForm.addEventListener('submit', (event) => {
            event.preventDefault();
            this.submitGuess();
        });
        this.elements.nextRoundButton.addEventListener('click', (event) => {
            // The second click of a double click on another button must not skip the answer
            if (event.detail > 1) return;
            this.advanceGame();
        });
        this.elements.endGameButton.addEventListener('click', () => this.endGameEarly());

        // Share the list with a link
        this.elements.shareButton.addEventListener('click', () => this.shareList());
        this.elements.loadSharedListButton.addEventListener('click', () => this.loadSharedList());
        this.elements.dismissSharedListButton.addEventListener('click', (event) => {
            // The second click of a double click on "Reemplazar mi lista" must not close the result
            if (event.detail > 1) return;
            this.dismissSharedList();
        });
        // Pasting a link into a tab that already has the game open does not reload the page
        window.addEventListener('hashchange', () => this.openSharedLink());

        // Another tab erased the stored settings (key is null when it erased the whole storage)
        window.addEventListener('storage', ({ key, newValue }) => {
            if ((key === STORAGE_KEY || key === null) && newValue === null) this.handleClearedInAnotherTab();
        });

        // Fullscreen change detection
        document.addEventListener('fullscreenchange', () => this.handleFullscreenChange());
    }

    /** Returns the saved settings; anything missing, unreadable or of the wrong type becomes its default. */
    readSettings() {
        let saved = null;
        try {
            saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
        } catch {
            // Storage is disabled or its content is corrupt
        }
        return {
            list: typeof saved?.list === 'string' ? saved.list : '',
            avoidDuplicates: saved?.avoidDuplicates === true
        };
    }

    /** Merges the changes into what is stored, so a stale tab only overwrites what it edits. */
    saveSettings(changes) {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...this.readSettings(), ...changes }));
            return true;
        } catch {
            return false;
        }
    }

    restoreSettings() {
        const { list, avoidDuplicates } = this.readSettings();
        this.elements.urlsTextarea.value = list;
        this.elements.avoidDuplicatesToggle.checked = avoidDuplicates;
        this.avoidDuplicates = avoidDuplicates;
    }

    saveList() {
        const lines = this.elements.urlsTextarea.value.split('\n');
        const safeLines = lines.filter(line => !this.hasApiKey(line));

        this.hasUnsavedList = !this.saveSettings({ list: safeLines.join('\n') });
        if (this.hasUnsavedList) {
            this.showSaveFailedMessage();
        } else if (safeLines.length < lines.length) {
            this.showListMessage("Las líneas con una clave de API (key=...) se pueden usar ahora, pero no se guardan. Guarda una copia aparte.");
        } else {
            this.elements.listMessage.classList.add('hidden');
        }
    }

    /** Detects Google API keys, even when the parameter name is percent-encoded. */
    hasApiKey(line) {
        const decoded = this.decodePercent(line).replace(/\s/g, '');
        return /(^|[?&;])key=/i.test(decoded) || decoded.includes('AIza');
    }

    decodePercent(text) {
        return text.replace(/%([0-9a-f]{2})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
    }

    clearSettings() {
        if (!confirm('¿Borrar toda la lista, incluidas las líneas no guardadas, y los ajustes?')) return;

        try {
            localStorage.removeItem(STORAGE_KEY);
        } catch {
            // Storage is disabled, so there is nothing to erase
        }
        this.resetSettings();
        this.elements.listMessage.classList.add('hidden');
    }

    resetSettings(list = '') {
        this.hideShareResult();
        this.elements.urlsTextarea.value = list;
        this.elements.avoidDuplicatesToggle.checked = false;
        this.avoidDuplicates = false;
    }

    /** Drops what this tab would save again; text that was never saved stays, as it has no other copy. */
    handleClearedInAnotherTab() {
        const list = this.elements.urlsTextarea.value;
        const unsavedLines = this.hasUnsavedList
            ? list
            : list.split('\n').filter(line => this.hasApiKey(line)).join('\n');
        if (list === unsavedLines && !this.avoidDuplicates) return;

        this.resetSettings(unsavedLines);
        this.showListMessage('La lista y los ajustes se borraron desde otra pestaña.');
        this.expandFormContent();
    }

    showSaveFailedMessage() {
        this.showListMessage("Este navegador no pudo guardar los últimos cambios. Guarda una copia de tu lista antes de recargar o cerrar la página.");
    }

    showListMessage(message) {
        // Rewriting the same text would make screen readers repeat the alert on every keystroke
        if (this.elements.listMessage.textContent !== message) this.elements.listMessage.textContent = message;
        this.elements.listMessage.classList.remove('hidden');
    }

    expandFormContent() {
        this.elements.formContent.classList.remove('collapsed');
        this.elements.formContent.classList.add('expanded');
        this.elements.toggleArrow.classList.remove('rotate-180');
    }

    toggleFormContent() {
        const isCollapsed = this.elements.formContent.classList.contains('collapsed');
        
        if (isCollapsed) {
            this.expandFormContent();
        } else {
            this.collapseFormContent();
        }
    }

    collapseFormContent() {
        this.elements.formContent.classList.remove('expanded');
        this.elements.formContent.classList.add('collapsed');
        this.elements.toggleArrow.classList.add('rotate-180');
    }

    generateConsistentFantasyName(url) {
        let hash = 0;
        if (url.length === 0) return "Ubicación Sin Nombre ❓";
        
        for (let i = 0; i < url.length; i++) {
            const char = url.charCodeAt(i);
            hash = ((hash << 5) - hash) + char;
            hash |= 0; // Convert to a 32bit integer
        }
        
        const adjIndex = Math.abs(hash) % this.fantasyAdjectives.length;
        const nounIndex = Math.abs(hash) % this.fantasyNouns.length;
        const emojiIndex = Math.abs(hash * 3) % this.emojis.length;
        
        return `${this.fantasyAdjectives[adjIndex]} ${this.fantasyNouns[nounIndex]} ${this.emojis[emojiIndex]}`;
    }

    /** Returns the normalized URL, or null unless it is an https Google Maps embed. */
    parseEmbedUrl(rawUrl) {
        let parsed;
        try {
            parsed = new URL(rawUrl.replace(/^\/\//, 'https://'));
        } catch {
            return null;
        }

        const isGoogleMapsEmbed = parsed.protocol === 'https:'
            && GOOGLE_MAPS_HOSTS.includes(parsed.host)
            && /^\/maps\/embed(\/|$)/.test(parsed.pathname);
        return isGoogleMapsEmbed ? parsed.href : null;
    }

    parseLocationData(urlsInput) {
        return urlsInput.split('\n')
            .map(line => {
                const parts = line.split(',');
                let url = parts[0] ? parts[0].trim() : '';
                const name = parts.slice(1).join(',').trim();

                // Extract URL from iframe tag if present
                if (url.startsWith('<iframe')) {
                    const srcMatch = url.match(/src="([^"]+)"/);
                    if (srcMatch && srcMatch[1]) {
                        url = srcMatch[1].replace(/&amp;/g, '&');
                    }
                }
                return {
                    url: this.parseEmbedUrl(url),
                    name: name || UNNAMED_LOCATION_LABEL,
                    isNamed: name !== ''
                };
            })
            .filter(loc => loc.url !== null);
    }

    filterAvailableLocations(locations) {
        if (!this.avoidDuplicates) return locations;
        
        const revealedUrls = this.locationHistory.map(loc => loc.url);
        return locations.filter(loc => !revealedUrls.includes(loc.url));
    }

    showRandomLocation() {
        // Reset state
        this.resetLocationState();
        this.elements.listMessage.classList.add('hidden');
        
        const urlsInput = this.elements.urlsTextarea.value;
        const allLocations = this.parseLocationData(urlsInput);
        if (allLocations.length === 0) {
            this.showEmptyListMessage(urlsInput);
            return;
        }

        const locations = this.filterAvailableLocations(allLocations);

        if (locations.length === 0) {
            this.showAllExploredMessage();
            return;
        }

        // Group locations by name and calculate probabilities
        const locationGroups = this.groupLocationsByName(locations);
        const selectedGroup = this.selectLocationGroupByProbability(locationGroups);
        const randomLocation = this.selectRandomLocationFromGroup(selectedGroup);
        const fantasyName = this.generateConsistentFantasyName(randomLocation.url);

        this.setCurrentLocation(randomLocation, fantasyName);
        this.displayLocation();
    }

    /** Groups by name; each unnamed URL is its own group, so it weighs as much as a name. */
    groupLocationsByName(locations) {
        const groups = new Map();
        
        locations.forEach(location => {
            const key = location.isNamed ? `name:${location.name}` : `url:${location.url}`;
            if (!groups.has(key)) {
                groups.set(key, { name: location.name, locations: [] });
            }
            groups.get(key).locations.push(location);
        });
        
        return groups;
    }

    selectLocationGroupByProbability(locationGroups) {
        const groups = [...locationGroups.values()];
        return groups[Math.floor(Math.random() * groups.length)];
    }

    selectRandomLocationFromGroup(group) {
        const randomIndex = Math.floor(Math.random() * group.locations.length);
        return group.locations[randomIndex];
    }

    resetLocationState() {
        this.currentLocationRealName = '';
        this.currentLocationFantasyName = '';
        this.currentLocationUrl = '';
        this.elements.streetViewFrame.classList.add('zoomed-view');
        this.elements.streetViewFrame.classList.remove('unzoomed-view');
        this.elements.nameDisplay.classList.add('hidden');
    }

    setCurrentLocation(location, fantasyName) {
        this.currentLocationRealName = location.name;
        this.currentLocationFantasyName = fantasyName;
        this.currentLocationUrl = location.url;
        this.isCurrentLocationInHistory = false;
    }

    displayLocation() {
        this.elements.placeholder.classList.add('hidden');
        this.elements.streetViewFrame.src = this.currentLocationUrl;
        this.elements.streetViewFrame.classList.remove('hidden');
        this.renderSelectedUrl();
        this.elements.urlDisplayContainer.classList.remove('hidden');
    }

    renderSelectedUrl() {
        const fantasyName = document.createElement('span');
        fantasyName.className = 'font-bold';
        fantasyName.textContent = this.currentLocationFantasyName;
        this.elements.selectedUrlElement.replaceChildren(fantasyName, ` - ${this.currentLocationUrl}`);
    }

    showEmptyListMessage(urlsInput) {
        const message = urlsInput.trim() === ''
            ? "Aún no hay ubicaciones. Pega tu lista de URLs en 'Ajustes y Carga de Datos' para empezar."
            : "Ninguna línea tiene una URL válida. Usa enlaces de inserción que empiecen con https://www.google.com/maps/embed.";
        this.showPlaceholderMessage(message);

        // Opening the panel can push the placeholder off screen, so the message is repeated next to the list
        this.showListMessage(message);
        this.expandFormContent();
        this.elements.urlsTextarea.focus();
    }

    showAllExploredMessage() {
        this.showPlaceholderMessage(
            "¡Has explorado todas las ubicaciones! Desactiva 'Evitar repeticiones' o agrega nuevas ubicaciones.");
    }

    showPlaceholderMessage(message) {
        this.elements.placeholder.textContent = message;
        this.elements.placeholder.classList.remove('hidden');
        this.elements.streetViewFrame.classList.add('hidden');
        this.elements.urlDisplayContainer.classList.add('hidden');
        this.elements.nameDisplay.classList.add('hidden');
        
        this.elements.streetViewContainer.classList.add('border-2', 'border-red-500');
        setTimeout(() => {
            this.elements.streetViewContainer.classList.remove('border-2', 'border-red-500');
        }, 2000);
    }

    revealLocationName() {
        if (!this.currentLocationRealName) return;

        this.elements.selectedRealNameElement.textContent = this.currentLocationRealName;
        this.elements.nameDisplay.classList.remove('hidden');
        
        // Launch confetti, unless its script did not load
        if (typeof confetti === 'function') {
            confetti({
                particleCount: 100,
                spread: 70,
                origin: { y: 0.6 }
            });
        }

        // Remove zoom
        this.elements.streetViewFrame.classList.remove('zoomed-view');
        this.elements.streetViewFrame.classList.add('unzoomed-view');

        // Add to history if not already added
        if (!this.isCurrentLocationInHistory) {
            this.addToHistory();
            this.isCurrentLocationInHistory = true;
        }
    }

    addToHistory() {
        this.locationHistory.unshift({
            url: this.currentLocationUrl,
            realName: this.currentLocationRealName,
            fantasyName: this.currentLocationFantasyName
        });
        this.updateHistoryDisplay();
    }

    updateHistoryDisplay() {
        this.elements.historyList.replaceChildren();
        
        // Show/hide history section based on whether there are locations
        if (this.locationHistory.length > 0) {
            this.elements.historySection.classList.remove('hidden');
        } else {
            this.elements.historySection.classList.add('hidden');
            return;
        }
        
        this.locationHistory.forEach(loc => {
            this.elements.historyList.appendChild(this.createHistoryItem(loc));
        });
    }

    createHistoryItem(loc) {
        const fantasyName = document.createElement('span');
        fantasyName.className = 'text-lg font-bold text-cyan-400';
        fantasyName.textContent = loc.fantasyName;

        const title = document.createElement('p');
        title.className = 'text-sm font-semibold text-gray-300';
        title.append(fantasyName, ` (${loc.realName})`);

        const link = document.createElement('a');
        link.href = loc.url;
        link.target = '_blank';
        link.className = 'text-xs text-cyan-400 hover:underline break-all block';
        link.textContent = loc.url;

        const details = document.createElement('div');
        details.className = 'flex-1 space-y-1';
        details.append(title, link);

        const revisitButton = document.createElement('button');
        revisitButton.className = 'revisit-button bg-gray-600 hover:bg-gray-500 text-white font-bold py-2 px-4 rounded-lg transition-transform transform hover:scale-105 focus:outline-none focus:ring-2 focus:ring-gray-400/50 shadow-md';
        revisitButton.textContent = 'Revisitar';
        revisitButton.addEventListener('click', () => this.revisitLocation(loc));

        const listItem = document.createElement('li');
        listItem.className = 'bg-gray-800 p-4 rounded-xl shadow-md border border-gray-700 flex flex-col md:flex-row items-start md:items-center justify-between space-y-2 md:space-y-0';
        listItem.append(details, revisitButton);
        return listItem;
    }

    revisitLocation(location) {
        this.currentLocationRealName = location.realName;
        this.currentLocationFantasyName = location.fantasyName;
        this.currentLocationUrl = location.url;
        this.isCurrentLocationInHistory = true;

        this.elements.listMessage.classList.add('hidden');
        this.elements.placeholder.classList.add('hidden');
        this.elements.streetViewFrame.src = location.url;
        this.elements.streetViewFrame.classList.remove('hidden');
        this.renderSelectedUrl();
        this.elements.urlDisplayContainer.classList.remove('hidden');

        this.elements.selectedRealNameElement.textContent = this.currentLocationRealName;
        this.elements.nameDisplay.classList.remove('hidden');
        this.elements.streetViewFrame.classList.remove('zoomed-view');
        this.elements.streetViewFrame.classList.add('unzoomed-view');
    }

    /** Names that look the same on screen get the same key; names without visible characters get an empty one. */
    getNameKey(name) {
        return name
            .replace(/[\p{Cf}\p{Default_Ignorable_Code_Point}\u2800]/gu, '')
            .normalize('NFKC')
            .replace(/\s+/g, ' ')
            .trim()
            .toLowerCase();
    }

    /** Returns the locations a guess can be scored on: one name per place and one spelling per name. */
    getPlayableLocations(locations) {
        const names = new Map();
        const playable = new Map();

        locations.forEach(({ url, name, isNamed }) => {
            const key = this.getNameKey(name);
            // The same embed can be written with another Google domain or encoding
            const place = new URL(url).searchParams.get('pb') || url;
            if (!isNamed || key === '' || playable.has(place)) return;
            if (!names.has(key)) names.set(key, name);
            playable.set(place, { url, name: names.get(key), isNamed });
        });
        return [...playable.values()];
    }

    shuffle(items) {
        const shuffled = [...items];
        for (let i = shuffled.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
        }
        return shuffled;
    }

    /** Names that can no longer be the answer only fill the gaps, because players could rule them out. */
    createGuessOptions(answer, names, remaining) {
        const isPossible = name => remaining.some(loc => loc.name === name);
        const wrongNames = this.shuffle(names.filter(name => name !== answer))
            .sort((a, b) => isPossible(b) - isPossible(a));
        return this.shuffle([answer, ...wrongNames.slice(0, MAX_GUESS_OPTIONS - 1)]);
    }

    readPlayers() {
        const players = this.elements.playersInput.value.split(',').map(name => name.trim()).filter(name => this.getNameKey(name) !== '');
        return players.length > 0 ? players : ['Jugador 1'];
    }

    showGameSetupMessage(message) {
        this.elements.gameSetupMessage.textContent = message;
        this.elements.gameSetupMessage.classList.remove('hidden');
    }

    startGame() {
        if (this.game) return;
        this.elements.gameSetupMessage.classList.add('hidden');

        const urlsInput = this.elements.urlsTextarea.value;
        const allLocations = this.parseLocationData(urlsInput);
        if (allLocations.length === 0) {
            this.resetLocationState();
            this.showEmptyListMessage(urlsInput);
            return;
        }

        const playable = this.getPlayableLocations(allLocations);
        const names = [...new Set(playable.map(loc => loc.name))];
        if (names.length < 2) {
            this.showGameSetupMessage("Para jugar con puntaje, la lista necesita al menos dos nombres distintos. Puedes seguir jugando sin puntaje con 'Mostrar Ubicación Aleatoria'.");
            return;
        }

        const remaining = this.filterAvailableLocations(playable);
        if (new Set(remaining.map(loc => loc.name)).size < 2) {
            this.showGameSetupMessage("Quedan menos de dos nombres distintos por revelar. Desactiva 'Evitar repeticiones' o agrega nuevas ubicaciones.");
            return;
        }

        const players = this.readPlayers();
        if (new Set(players.map(name => this.getNameKey(name))).size < players.length) {
            this.showGameSetupMessage('Hay jugadores con el mismo nombre. Usa un nombre distinto para cada uno.');
            this.elements.playersInput.focus();
            return;
        }

        const requestedRounds = Math.max(1, Math.floor(Number(this.elements.roundsInput.value)) || 1);
        this.game = {
            players,
            names,
            remaining,
            requestedRounds,
            // The last place left would have no other possible name next to it
            totalRounds: Math.min(requestedRounds, remaining.length - 1),
            rounds: [],
            isFinished: false
        };
        this.elements.inputFormContainer.classList.add('hidden');
        this.elements.gameSetup.classList.add('hidden');
        this.elements.shareSetup.classList.add('hidden');
        this.elements.showNameButton.classList.add('hidden');
        this.elements.gamePanel.classList.remove('hidden');
        this.startRound();
    }

    startRound() {
        const { game } = this;
        const group = this.selectLocationGroupByProbability(this.groupLocationsByName(game.remaining));
        const location = this.selectRandomLocationFromGroup(group);
        game.remaining = game.remaining.filter(loc => loc !== location);
        game.rounds.push({
            answer: location.name,
            options: this.createGuessOptions(location.name, game.names, game.remaining),
            guesses: new Map(),
            isRevealed: false
        });

        this.resetLocationState();
        this.setCurrentLocation(location, this.generateConsistentFantasyName(location.url));
        this.hideAnswerClues();
        this.showLocationInNewFrame(location.url);
        this.renderTurn();
        this.elements.streetViewContainer.scrollIntoView({ block: 'start' });
    }

    /** The URL can hold the place, and the fantasy name matches the one in the history if it was revealed before. */
    hideAnswerClues() {
        this.elements.urlDisplayContainer.classList.add('hidden');
        this.elements.selectedUrlElement.replaceChildren();
        this.elements.historySection.classList.add('hidden');
    }

    /** A new iframe adds no browser history, so the Back button cannot swap the place being guessed. */
    showLocationInNewFrame(url) {
        const frame = this.elements.streetViewFrame.cloneNode();
        frame.src = url;
        frame.classList.remove('hidden');
        this.elements.streetViewFrame.replaceWith(frame);
        this.elements.streetViewFrame = frame;
        this.elements.placeholder.classList.add('hidden');
    }

    getCurrentRound() {
        return this.game.rounds[this.game.rounds.length - 1];
    }

    /** A different player starts each round, because whoever goes later can see the earlier guesses. */
    getCurrentPlayer() {
        const { players, rounds } = this.game;
        return players[(rounds.length - 1 + this.getCurrentRound().guesses.size) % players.length];
    }

    renderTurn() {
        const { rounds, requestedRounds, totalRounds } = this.game;
        this.elements.gameHeading.textContent = `Ronda ${rounds.length} de ${totalRounds}: turno de ${this.getCurrentPlayer()}`;
        this.elements.gameDetail.textContent = totalRounds < requestedRounds
            ? `La lista alcanza para ${totalRounds} ${totalRounds === 1 ? 'ronda' : 'rondas'}.`
            : '';

        this.guessInputs = [];
        this.elements.guessOptions.replaceChildren(
            ...this.getCurrentRound().options.map(name => this.createGuessOption(name)));
        this.elements.guessForm.classList.remove('hidden');
        this.elements.scoreTable.classList.add('hidden');
        this.elements.nextRoundButton.classList.add('hidden');
        this.elements.endGameButton.classList.remove('hidden');
        // The first turn keeps the map in view; later ones make sure the player's name is visible
        this.elements.gameHeading.focus({ preventScroll: this.getCurrentRound().guesses.size === 0 });
    }

    createGuessOption(name) {
        const input = document.createElement('input');
        input.type = 'radio';
        input.name = 'guess';
        input.required = true;
        input.className = 'w-5 h-5 shrink-0 accent-cyan-500';
        this.guessInputs.push(input);

        const text = document.createElement('span');
        text.className = 'min-w-0 break-words';
        text.textContent = name;

        const label = document.createElement('label');
        label.className = 'guess-option flex items-center gap-3 bg-gray-900 border border-gray-600 rounded-lg p-3 cursor-pointer hover:border-cyan-500 transition';
        label.append(input, text);
        return label;
    }

    submitGuess() {
        if (!this.game || this.game.isFinished) return;
        const round = this.getCurrentRound();
        const guess = round.options[this.guessInputs.findIndex(input => input.checked)];
        if (round.isRevealed || guess === undefined) return;

        round.guesses.set(this.getCurrentPlayer(), guess);
        if (round.guesses.size < this.game.players.length) {
            this.renderTurn();
        } else {
            this.revealRound(round);
        }
    }

    /** Counts the points from the revealed rounds, so no action can add the same point twice. */
    getScore(player) {
        return this.game.rounds.filter(round => round.isRevealed && round.guesses.get(player) === round.answer).length;
    }

    revealRound(round) {
        const { players, rounds, totalRounds } = this.game;
        round.isRevealed = true;

        this.elements.gameHeading.textContent = `Ronda ${rounds.length} de ${totalRounds}: la respuesta es ${round.answer}`;
        this.elements.gameDetail.textContent = '';
        this.renderScores(['Jugador', 'Eligió', 'Puntos'], players.map(player => {
            const guess = round.guesses.get(player);
            return [player, `${guess === round.answer ? '✅ Acertó' : '❌ Falló'}: ${guess}`, this.getScore(player)];
        }));
        this.elements.guessForm.classList.add('hidden');
        this.elements.nextRoundButton.textContent = rounds.length < totalRounds ? 'Siguiente ronda' : 'Ver resultados';
        this.elements.nextRoundButton.classList.remove('hidden');

        this.renderSelectedUrl();
        this.elements.urlDisplayContainer.classList.remove('hidden');
        this.elements.gameHeading.focus();
        this.revealLocationName();
        this.elements.nameDisplay.classList.add('hidden');
    }

    renderScores(headers, rows) {
        const createCell = (tagName, text) => {
            const cell = document.createElement(tagName);
            cell.className = 'p-2 text-left align-top break-words';
            cell.textContent = String(text);
            return cell;
        };
        this.elements.scoreHead.replaceChildren(...headers.map(header => {
            const cell = createCell('th', header);
            cell.scope = 'col';
            return cell;
        }));
        this.elements.scoreRows.replaceChildren(...rows.map(values => {
            const row = document.createElement('tr');
            row.className = 'border-t border-gray-700';
            row.append(...values.map(value => createCell('td', value)));
            return row;
        }));
        this.elements.scoreTable.classList.remove('hidden');
    }

    advanceGame() {
        if (!this.game) return;
        if (this.game.isFinished) {
            this.closeGame();
        } else if (this.getCurrentRound().isRevealed) {
            if (this.game.rounds.length < this.game.totalRounds) {
                this.startRound();
            } else {
                this.showResults();
            }
        }
    }

    endGameEarly() {
        if (!this.game || this.game.isFinished) return;
        if (!confirm('¿Terminar la partida? Solo cuentan las rondas con la respuesta revelada.')) return;

        if (!this.getCurrentRound().isRevealed) {
            this.game.rounds.pop();
            this.resetLocationState();
            this.elements.streetViewFrame.classList.add('hidden');
            this.elements.placeholder.textContent = INITIAL_PLACEHOLDER;
            this.elements.placeholder.classList.remove('hidden');
        }
        if (this.game.rounds.length > 0) {
            this.showResults();
        } else {
            this.closeGame();
        }
    }

    showResults() {
        this.game.isFinished = true;
        const { rounds, totalRounds } = this.game;
        const scores = this.game.players
            .map(player => ({ player, score: this.getScore(player) }))
            .sort((a, b) => b.score - a.score);

        this.elements.gameHeading.textContent = this.describeWinners(scores);
        this.elements.gameDetail.textContent = `Rondas jugadas: ${rounds.length} de ${totalRounds}.`;
        this.renderScores(['Puesto', 'Jugador', 'Puntos'], scores.map(({ player, score }) =>
            [scores.findIndex(other => other.score === score) + 1, player, score]));
        this.elements.guessForm.classList.add('hidden');
        this.elements.endGameButton.classList.add('hidden');
        this.elements.nextRoundButton.textContent = 'Cerrar resultados';
        this.elements.nextRoundButton.classList.remove('hidden');
        this.updateHistoryDisplay();
        this.elements.gameHeading.focus();
    }

    describeWinners(scores) {
        const best = scores[0].score;
        const winners = scores.filter(({ score }) => score === best).map(({ player }) => player);
        if (scores.length === 1) return `Resultado de ${winners[0]}`;
        if (best === 0) return 'Nadie acertó';
        return winners.length === 1 ? `Ganó ${winners[0]}` : `Empate: ${winners.join(', ')}`;
    }

    /** Returns to the mode without score. */
    closeGame() {
        this.game = null;
        this.elements.gamePanel.classList.add('hidden');
        this.elements.inputFormContainer.classList.remove('hidden');
        this.elements.gameSetup.classList.remove('hidden');
        this.elements.shareSetup.classList.remove('hidden');
        this.elements.showNameButton.classList.remove('hidden');
        this.updateHistoryDisplay();
        // Not the start button: a held Enter would start another game
        this.elements.gameSetupSummary.focus();
    }

    /** Splits a list into the lines that can travel in a link, rewritten as `URL,Name`, and what stays out. */
    getShareableList(text) {
        // A lone \r would become a new line, not validated here, once it is written in the textarea
        const lines = text.split(/\r\n?|\n/).filter(line => line.trim() !== '');
        // Stricter than for saving: a key written inside a name would also reach other people
        const safeLines = lines.filter(line =>
            !this.hasApiKey(line) && !/(\b|_|api)key\s*=/i.test(this.decodePercent(line)));
        const locations = this.parseLocationData(safeLines.join('\n'));
        return {
            list: locations.map(({ url, name, isNamed }) => (isNamed ? `${url},${name}` : url)).join('\n'),
            count: locations.length,
            linesWithKey: lines.length - safeLines.length,
            invalidLines: safeLines.length - locations.length
        };
    }

    /** Compresses the list as zlib, whose checksum reveals a damaged link, written in base64url. */
    async encodeSharedList(list) {
        const compressed = new Blob([list]).stream().pipeThrough(new CompressionStream('deflate'));
        const bytes = new Uint8Array(await new Response(compressed).arrayBuffer());
        return btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(''))
            .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }

    /** Throws if the payload is damaged, and returns null if it is larger than any link made here. */
    async decodeSharedList(payload) {
        if (payload.length > MAX_LINK_LENGTH) return null;

        const bytes = Uint8Array.from(atob(payload.replace(/-/g, '+').replace(/_/g, '/')), char => char.charCodeAt(0));
        const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
        const decoder = new TextDecoder('utf-8', { fatal: true });
        let list = '';
        let size = 0;
        for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
            size += chunk.value.length;
            if (size > MAX_SHARED_BYTES) {
                reader.cancel().catch(() => {});
                return null;
            }
            list += decoder.decode(chunk.value, { stream: true });
        }
        return list + decoder.decode();
    }

    async shareList() {
        this.hideShareResult();
        const { list, count, linesWithKey, invalidLines } = this.getShareableList(this.elements.urlsTextarea.value);
        const leftOut = [
            linesWithKey > 0 && `${linesWithKey} con una clave de API (key=...)`,
            invalidLines > 0 && `${invalidLines} sin una URL válida`
        ].filter(Boolean);
        const leftOutMessage = leftOut.length > 0 ? ` Líneas que no se comparten: ${leftOut.join(' y ')}.` : '';

        if (count === 0) {
            this.showShareMessage(`No hay ubicaciones para compartir. Pega tu lista en 'Ajustes y Carga de Datos'.${leftOutMessage}`);
            return;
        }
        if (typeof CompressionStream !== 'function') {
            this.showShareMessage('Este navegador no puede crear el enlace. Actualízalo o usa otro.');
            return;
        }

        const payload = await this.encodeSharedList(list);
        const link = `${location.origin}${location.pathname}${SHARE_PREFIX}${payload}`;
        if (link.length > MAX_LINK_LENGTH || new Blob([list]).size > MAX_SHARED_BYTES) {
            this.showShareMessage(`La lista es demasiado larga para un enlace (ubicaciones: ${count}). El enlace puede tener hasta ${MAX_LINK_LENGTH} caracteres, porque algunas apps de mensajes no aceptan más; suelen caber unas 15 ubicaciones. Comparte una lista más corta.${leftOutMessage}`);
            return;
        }

        const content = `Ubicaciones incluidas: ${count}.${leftOutMessage}`;
        try {
            await navigator.clipboard.writeText(link);
            this.showShareMessage(`Enlace copiado. ${content}`);
        } catch {
            this.elements.shareLink.value = link;
            this.elements.shareLinkField.classList.remove('hidden');
            this.elements.shareLink.focus();
            this.elements.shareLink.select();
            this.showShareMessage(`El navegador no permitió copiar. Copia el enlace que aparece abajo. ${content}`);
        }
    }

    showShareMessage(message) {
        this.elements.shareMessage.textContent = message;
    }

    hideShareResult() {
        this.elements.shareMessage.textContent = '';
        this.elements.shareLink.value = '';
        this.elements.shareLinkField.classList.add('hidden');
    }

    /** Reads a list from the address bar and takes it out of there; it is only used after validating it. */
    async openSharedLink() {
        const { hash, pathname, search } = location;
        if (!hash.startsWith(SHARE_PREFIX)) return;
        history.replaceState(null, '', pathname + search);

        if (typeof DecompressionStream !== 'function') {
            this.showSharedListError('Este navegador no puede leer enlaces con listas. Actualízalo, o abre en otro navegador el enlace que te enviaron.');
            return;
        }
        let text;
        try {
            text = await this.decodeSharedList(hash.slice(SHARE_PREFIX.length));
        } catch {
            this.showSharedListError('El enlace está incompleto o dañado. Pide que te lo envíen de nuevo.');
            return;
        }
        if (text === null) {
            this.showSharedListError('El enlace trae más datos de los que puede tener una lista compartida.');
            return;
        }

        const shared = this.getShareableList(text);
        if (shared.count === 0) {
            this.showSharedListError('El enlace no trae ninguna ubicación válida de Google Maps.');
            return;
        }
        this.sharedList = shared;
        // Another tab may have saved a list after this one was opened
        const currentLists = [this.elements.urlsTextarea.value, this.readSettings().list];
        if (currentLists.some(list => this.wouldLoseLines(list, shared.list))) {
            this.showSharedListPanel('Te compartieron una lista',
                `Ubicaciones: ${shared.count}. Ya tienes una lista en este navegador: si la reemplazas, no podrás recuperarla.`, true);
        } else {
            this.loadSharedList();
        }
    }

    wouldLoseLines(currentList, newList) {
        const { list, linesWithKey, invalidLines } = this.getShareableList(currentList);
        return linesWithKey + invalidLines > 0 || (list !== '' && list !== newList);
    }

    loadSharedList() {
        if (!this.sharedList) return;
        const { list, count } = this.sharedList;
        this.hideShareResult();
        this.elements.listMessage.classList.add('hidden');
        this.elements.placeholder.textContent = INITIAL_PLACEHOLDER;
        this.hideListAtOnce();
        this.elements.urlsTextarea.value = list;
        this.hasUnsavedList = !this.saveSettings({ list });

        this.showSharedListPanel('Lista cargada', [
            `Ubicaciones: ${count}.`,
            this.getSharedListNextStep(),
            "Los nombres son las respuestas: si no quieres verlos, no abras 'Ajustes y Carga de Datos'.",
            this.hasUnsavedList ? 'Este navegador no pudo guardarla: no cierres ni recargues la página.' : ''
        ].filter(Boolean).join(' '));
    }

    getSharedListNextStep() {
        if (this.game?.isFinished) return 'Para jugar con ella, cierra los resultados.';
        if (this.game) return 'La partida en curso sigue con la lista anterior.';
        return "Para jugar, haz clic en 'Mostrar Ubicación Aleatoria' o abre 'Partida con puntaje'.";
    }

    /** Closes the panel without its animation, which would show the answers for a moment. */
    hideListAtOnce() {
        const { formContent } = this.elements;
        formContent.style.transition = 'none';
        this.collapseFormContent();
        formContent.getBoundingClientRect();
        formContent.style.transition = '';
    }

    showSharedListError(message) {
        this.showSharedListPanel('No se pudo abrir la lista del enlace', `${message} Nada cambió en este navegador.`);
    }

    showSharedListPanel(heading, detail, isOffer = false) {
        if (!isOffer) this.sharedList = null;
        this.elements.sharedListHeading.textContent = heading;
        this.elements.sharedListDetail.textContent = detail;
        this.elements.loadSharedListButton.classList[isOffer ? 'remove' : 'add']('hidden');
        this.elements.dismissSharedListButton.textContent = isOffer ? 'Conservar la mía' : 'Cerrar';
        this.elements.sharedList.classList.remove('hidden');
        this.elements.sharedList.focus();
    }

    dismissSharedList() {
        this.sharedList = null;
        this.elements.sharedList.classList.add('hidden');
        // Not a button: a held Enter would press it
        this.elements.pageTitle.focus({ preventScroll: true });
        this.ignoreDoubleClick();
    }

    /** The page moves up when the panel closes, so a second click would land on another button and could start a draw. */
    ignoreDoubleClick() {
        const ignore = event => {
            if (event.detail < 2) return;
            event.preventDefault();
            event.stopPropagation();
        };
        window.addEventListener('click', ignore, true);
        setTimeout(() => window.removeEventListener('click', ignore, true), 500);
    }

    toggleFullscreen() {
        if (this.elements.streetViewContainer.requestFullscreen) {
            this.elements.streetViewContainer.requestFullscreen();
        } else {
            console.error("Tu navegador no soporta la API de Pantalla Completa.");
        }
    }

    handleFullscreenChange() {
        if (document.fullscreenElement) {
            // Entered fullscreen - hide button
            this.elements.fullscreenButton.classList.add('hidden');
        } else {
            // Exited fullscreen - show button
            this.elements.fullscreenButton.classList.remove('hidden');
        }
    }
}

// Initialize the application when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
    new StreetViewApp();
});

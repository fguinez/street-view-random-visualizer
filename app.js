// Street View Random Visualizer - Main Application Logic

const UNNAMED_LOCATION_LABEL = 'Nombre no disponible';
const GOOGLE_MAPS_HOSTS = ['www.google.com', 'google.com', 'maps.google.com'];
const STORAGE_KEY = 'street-view-random-visualizer';

class StreetViewApp {
    constructor() {
        // State variables
        this.currentLocationRealName = '';
        this.currentLocationFantasyName = '';
        this.currentLocationUrl = '';
        this.isCurrentLocationInHistory = false;
        this.locationHistory = [];
        this.avoidDuplicates = false;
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
            toggleArrow: document.getElementById('toggleArrow')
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
        this.elements.urlsTextarea.addEventListener('input', () => this.saveList());
        this.elements.clearSettingsButton.addEventListener('click', () => this.clearSettings());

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
        const decoded = line
            .replace(/%([0-9a-f]{2})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
            .replace(/\s/g, '');
        return /(^|[?&;])key=/i.test(decoded) || decoded.includes('AIza');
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
            // Collapse
            this.elements.formContent.classList.remove('expanded');
            this.elements.formContent.classList.add('collapsed');
            this.elements.toggleArrow.classList.add('rotate-180');
        }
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
        this.elements.listMessage.classList.add('hidden');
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
        
        // Launch confetti
        confetti({
            particleCount: 100,
            spread: 70,
            origin: { y: 0.6 }
        });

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

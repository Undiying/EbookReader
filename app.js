// app.js
document.addEventListener('DOMContentLoaded', () => {
    // --- State & DOM Elements ---
    const DOM = {
        app: document.getElementById('app'),
        viewLibrary: document.getElementById('view-library'),
        viewReader: document.getElementById('view-reader'),
        navItems: document.querySelectorAll('.nav-item'),
        appBottomNav: document.getElementById('app-bottom-nav'),
        
        // Reader specific
        readerTopBar: document.getElementById('reader-top-bar'),
        readerBottomBar: document.getElementById('reader-bottom-bar'),
        chapterTitle: document.getElementById('chapter-title'),
        progressPercentage: document.getElementById('progress-percentage'),
        btnPrev: document.getElementById('btn-prev'),
        btnNext: document.getElementById('btn-next'),
        btnLibraryReturn: document.getElementById('btn-library-return'),
        btnPageSettings: document.getElementById('btn-page-settings'),
        settingsModal: document.getElementById('settings-modal'),
        btnCloseSettings: document.getElementById('btn-close-settings'),
        themeOptions: document.querySelectorAll('.theme-card'),
        btnFontIncrease: document.getElementById('btn-font-increase'),
        btnFontDecrease: document.getElementById('btn-font-decrease'),
        fontSizeDisplay: document.getElementById('font-size-display'),
        viewer: document.getElementById('viewer'),
        emptyState: document.getElementById('empty-state'),
        
        // Library specific
        searchBar: document.getElementById('library-search'),
        searchResults: document.getElementById('search-results'),
        recentBooksList: document.getElementById('recent-books-list'),
        dropZone: document.getElementById('drop-zone'),
        fileUpload: document.getElementById('file-upload')
    };

    let state = {
        theme: localStorage.getItem('reader-theme') || 'default',
        fontSize: parseInt(localStorage.getItem('reader-fontSize')) || 100,
        immersive: false,
        book: null,
        rendition: null,
        currentLocation: null,
        currentBookId: null,
        bookmarks: [],
        locationsGenerated: false,
        totalLocations: 0
    };

    // --- Initialization ---
    initTheme();
    setupEventListeners();

    // --- Core Functions ---
    function initTheme() {
        setTheme(state.theme);
        updateFontSizeDisplay();
    }

    function setTheme(themeName) {
        state.theme = themeName;
        document.body.setAttribute('data-theme', themeName);
        localStorage.setItem('reader-theme', themeName);

        DOM.themeOptions.forEach(btn => {
            if(btn.dataset.setTheme === themeName) {
                btn.classList.add('active');
            } else {
                btn.classList.remove('active');
            }
        });

        applyThemeToRendition();
    }

    function applyThemeToRendition() {
        if (!state.rendition) return;

        const rootStyles = getComputedStyle(document.body);
        const bgColor = rootStyles.getPropertyValue('--bg-color').trim();
        const textColor = rootStyles.getPropertyValue('--text-color').trim();
        const fontFamily = rootStyles.getPropertyValue('--font-reader').trim();
        const padding = rootStyles.getPropertyValue('--reader-padding').trim();
        const lineHeight = rootStyles.getPropertyValue('--reader-line-height').trim();

        // ePub.js might throw errors randomly if hook is not ready, wrap in try/catch safely
        try {
            state.rendition.themes.register("currentTheme", {
                "body": {
                    "background": bgColor,
                    "color": textColor,
                    "font-family": fontFamily + " !important",
                    "padding": `0 ${padding} !important`,
                    "line-height": `${lineHeight} !important`
                },
                "p": {
                    "font-family": fontFamily + " !important",
                    "font-size": `${state.fontSize}% !important`,
                    "line-height": `${lineHeight} !important`
                },
                "h1, h2, h3, h4, h5, h6": {
                    "font-family": fontFamily + " !important",
                    "color": textColor + " !important"
                }
            });
            state.rendition.themes.select("currentTheme");
        } catch(e) {
            console.error("Error applying theme to rendition", e);
        }
    }

    function toggleImmersive() {
        state.immersive = !state.immersive;
        if (state.immersive) {
            document.body.classList.add('immersive-view');
            DOM.btnExitImmersive.classList.remove('hidden');
            // Ensure notes and theme panel are hidden
            DOM.notesPanel.classList.add('hidden');
            DOM.themeMenu.classList.add('hidden');
        } else {
            document.body.classList.remove('immersive-view');
            DOM.btnExitImmersive.classList.add('hidden');
        }
    }

    function changeFontSize(delta) {
        state.fontSize = Math.max(50, Math.min(300, state.fontSize + delta));
        localStorage.setItem('reader-fontSize', state.fontSize);
        updateFontSizeDisplay();
        applyThemeToRendition();
    }

    function updateFontSizeDisplay() {
        if (DOM.fontSizeDisplay) {
            DOM.fontSizeDisplay.textContent = `${state.fontSize}%`;
        }
    }

    // --- Search Library (Gutendex API) ---
    let searchTimeout = null;
    
    async function searchLibrary(query) {
        if (!query.trim()) {
            DOM.searchResults.classList.add('hidden');
            return;
        }

        try {
            // First display loading
            DOM.searchResults.innerHTML = '<div class="search-result-item"><span class="result-title">Searching...</span></div>';
            DOM.searchResults.classList.remove('hidden');

            const res = await fetch(`https://gutendex.com/books/?search=${encodeURIComponent(query)}`);
            const data = await res.json();
            
            // Limit to valid epubs
            const validBooks = data.results.filter(book => book.formats && (book.formats['application/epub+zip'] || book.formats['application/epub+zip; charset=utf-8']));
            
            renderSearchResults(validBooks);
        } catch (e) {
            console.error("Search failed:", e);
            DOM.searchResults.innerHTML = '<div class="search-result-item"><span class="result-title">Error fetching books.</span></div>';
        }
    }

    function renderSearchResults(books) {
        DOM.searchResults.innerHTML = '';
        if (books.length === 0) {
            DOM.searchResults.innerHTML = '<div class="search-result-item"><span class="result-title">No free EPUBs found.</span></div>';
        } else {
            books.slice(0, 10).forEach(book => {
                const item = document.createElement('div');
                item.className = 'search-result-item';
                
                const title = document.createElement('span');
                title.className = 'result-title';
                title.textContent = book.title;
                
                const author = document.createElement('span');
                author.className = 'result-author';
                author.textContent = book.authors && book.authors.length > 0 ? book.authors[0].name : "Unknown Author";

                item.appendChild(title);
                item.appendChild(author);

                item.addEventListener('click', () => {
                    DOM.searchResults.classList.add('hidden');
                    DOM.searchBar.value = '';
                    
                    let epubUrl = book.formats['application/epub+zip'] || book.formats['application/epub+zip; charset=utf-8'];
                    
                    // Route through proxy to avoid CORS
                    epubUrl = 'https://api.allorigins.win/raw?url=' + encodeURIComponent(epubUrl);
                    
                    loadBook(epubUrl);
                });

                DOM.searchResults.appendChild(item);
            });
        }
    }

    // --- Bookmarks & Comments ---
    function loadNotesData() {
        if (!state.currentBookId) return;
        
        // Load bookmarks
        const bms = localStorage.getItem(`bookmarks_${state.currentBookId}`);
        state.bookmarks = bms ? JSON.parse(bms) : [];
        renderBookmarks();

        // Load comments
        const comments = localStorage.getItem(`comments_${state.currentBookId}`);
        DOM.bookComments.value = comments || '';
    }

    function saveNotesData() {
        if (!state.currentBookId) return;
        localStorage.setItem(`bookmarks_${state.currentBookId}`, JSON.stringify(state.bookmarks));
        localStorage.setItem(`comments_${state.currentBookId}`, DOM.bookComments.value);
    }

    function addBookmark() {
        if (!state.currentLocation || !state.book) return;
        
        // Calculate a nice label 
        // We might not have percentage immediately if locations aren't generated
        let label = "Bookmark";
        if (state.locationsGenerated) {
            let pct = Math.round(state.book.locations.percentageFromCfi(state.currentLocation) * 100);
            label = `Location at ${pct}%`;
        } else {
            label = "Saved Location";
        }

        state.bookmarks.push({
            cfi: state.currentLocation,
            label: label,
            date: new Date().toISOString()
        });
        saveNotesData();
        renderBookmarks();
    }

    function renderBookmarks() {
        DOM.bookmarksList.innerHTML = '';
        state.bookmarks.forEach((bm, index) => {
            const li = document.createElement('li');
            
            const span = document.createElement('span');
            span.textContent = bm.label;
            
            const delBtn = document.createElement('i');
            delBtn.className = 'ph ph-trash delete-bookmark';
            delBtn.title = 'Delete Bookmark';
            
            delBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                state.bookmarks.splice(index, 1);
                saveNotesData();
                renderBookmarks();
            });

            li.addEventListener('click', () => {
                if(state.rendition) {
                    state.rendition.display(bm.cfi);
                }
            });

            li.appendChild(span);
            li.appendChild(delBtn);
            DOM.bookmarksList.appendChild(li);
        });
    }

    // --- ePub.js Integration ---
    function loadRemoteBook(url, title, author) {
        DOM.emptyState.innerHTML = '<i class="ph ph-spinner ph-custom-huge" style="animation: spin 1s linear infinite"></i><h2>Downloading Book...</h2><style>@keyframes spin { 100% { transform: rotate(360deg); } }</style>';
        DOM.emptyState.style.display = 'flex';

        if (state.book) {
            state.book.destroy();
        }

        // Route through proxy to avoid CORS
        let proxyUrl = 'https://corsproxy.io/?' + encodeURIComponent(url);

        fetch(proxyUrl, {cache: "no-store"})
            .then(res => {
                if (!res.ok) throw new Error("Network response was not ok: " + res.status);
                return res.arrayBuffer();
            })
            .then(buffer => {
                state.book = ePub(buffer);
                
                state.rendition = state.book.renderTo(DOM.viewer, {
                    width: "100%",
                    height: "100%",
                    spread: "none"
                });

                return state.rendition.display();
            })
            .then(() => {
                DOM.emptyState.style.display = 'none';
                DOM.bottomBar.classList.remove('hidden');
                DOM.btnNext.classList.remove('hidden');
                DOM.btnPrev.classList.remove('hidden');
                
                // Get Metadata
                state.book.loaded.metadata.then(meta => {
                    DOM.chapterTitle.textContent = meta.title || "Unknown Book";
                    const rawId = (meta.title || "") + "_" + (meta.creator || "");
                    state.currentBookId = btoa(unescape(encodeURIComponent(rawId))).replace(/=/g, '');
                    
                    loadNotesData(); 
                    
                    const savedCfi = localStorage.getItem(`reader_loc_${state.currentBookId}`);
                    if (savedCfi) {
                        state.rendition.display(savedCfi);
                    }
                });
                
                // Generate Locations for precise percentage tracking
                return state.book.locations.generate(1600);
            }).then((locations) => {
                state.locationsGenerated = true;
                state.totalLocations = locations.length;
                if (state.currentLocation) {
                    updateProgress(state.currentLocation);
                }
            }).catch(err => {
                console.error("Error loading epub:", err);
                DOM.emptyState.innerHTML = `<h2>Error Loading Book</h2><p>Could not load the selected book due to network or CORS restrictions.</p>`;
            });

        // We can only attach these hooks if rendition is created.
        // It's safer to attach them when the book is actually loaded.
        // But since state.book is created async now, we should poll or attach inside the promise.
        // Let's create an interval to attach hooks once rendition exists.
        
        let hookInterval = setInterval(() => {
            if (state.rendition) {
                clearInterval(hookInterval);
                state.rendition.hooks.content.register(() => {
                    applyThemeToRendition();
                });

                state.rendition.on("keyup", keyListener);
                
                state.rendition.on("relocated", function(location) {
                    state.currentLocation = location.start.cfi;
                    updateProgress(location.start.cfi);

                    if (state.currentBookId) {
                        localStorage.setItem(`reader_loc_${state.currentBookId}`, state.currentLocation);
                    }
                    
                    if (state.book && state.book.navigation) {
                        let navItem = state.book.navigation.get(location.start.href);
                        if (navItem) {
                            DOM.chapterTitle.textContent = navItem.label;
                        }
                    }
                });
            }
        }, 100);
    }

    function updateProgress(cfi) {
        if (state.locationsGenerated) {
            const percentage = Math.round(state.book.locations.percentageFromCfi(cfi) * 100);
            DOM.progressPercentage.textContent = `${percentage}%`;
        } else {
            DOM.progressPercentage.textContent = `...`;
        }
    }

    function keyListener(e) {
        if ((e.keyCode || e.which) == 37) {
            state.rendition && state.rendition.prev();
        }
        if ((e.keyCode || e.which) == 39) {
            state.rendition && state.rendition.next();
        }
    }

    // --- Setup Main Listeners ---
    function setupEventListeners() {
        // Navigation Tabs
        DOM.navItems.forEach(btn => {
            btn.addEventListener('click', () => switchView(btn.dataset.target));
        });

        // Reader Controls
        DOM.btnLibraryReturn.addEventListener('click', () => switchView('view-library'));
        
        DOM.btnPageSettings.addEventListener('click', () => {
            DOM.settingsModal.classList.remove('hidden');
        });
        
        DOM.btnCloseSettings.addEventListener('click', () => {
            DOM.settingsModal.classList.add('hidden');
        });

        // Toggle chrome by tapping middle of screen
        DOM.viewer.addEventListener('click', (e) => {
            // Don't toggle if clicking settings
            if (!DOM.settingsModal.classList.contains('hidden')) return;
            toggleReaderChrome();
        });

        DOM.themeOptions.forEach(btn => {
            btn.addEventListener('click', () => setTheme(btn.dataset.setTheme));
        });

        DOM.btnFontIncrease.addEventListener('click', () => changeFontSize(10));
        DOM.btnFontDecrease.addEventListener('click', () => changeFontSize(-10));
        DOM.btnPrev.addEventListener('click', () => state.rendition && state.rendition.prev());
        DOM.btnNext.addEventListener('click', () => state.rendition && state.rendition.next());

        // Library Controls
        DOM.searchBar.addEventListener('input', (e) => {
            clearTimeout(searchTimeout);
            searchTimeout = setTimeout(() => searchLibrary(e.target.value), 750);
        });
        
        document.addEventListener('click', (e) => {
            if (!DOM.searchBar.contains(e.target) && !DOM.searchResults.contains(e.target)) {
                DOM.searchResults.classList.add('hidden');
            }
        });

        // Drag and Drop (Local Files)
        DOM.dropZone.addEventListener('dragover', (e) => {
            e.preventDefault();
            DOM.dropZone.classList.add('dragover');
        });

        DOM.dropZone.addEventListener('dragleave', (e) => {
            e.preventDefault();
            DOM.dropZone.classList.remove('dragover');
        });

        DOM.dropZone.addEventListener('drop', (e) => {
            e.preventDefault();
            DOM.dropZone.classList.remove('dragover');
            if (e.dataTransfer.files.length) {
                handleFileSelection(e.dataTransfer.files[0]);
            }
        });

        DOM.fileUpload.addEventListener('change', (e) => {
            if (e.target.files.length) {
                handleFileSelection(e.target.files[0]);
            }
        });

        // Keyboard & global touches
        document.addEventListener("keyup", keyListener, false);
        
        // Only attach swipe tracking if we are in reader mode to prevent library scroll interference
        document.addEventListener("touchstart", (e) => {
            if(document.body.classList.contains('reading-mode')) handleTouchStart(e);
        }, {passive: true});
        document.addEventListener("touchend", (e) => {
            if(document.body.classList.contains('reading-mode')) handleTouchEnd(e);
        }, {passive: true});
    }
});

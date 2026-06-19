// App State Management
let allReleaseNotes = [];
let filteredNotes = [];
let selectedNoteId = null;
let currentFilter = 'All';
let currentSearchQuery = '';

// DOM Elements
const notesContainer = document.getElementById('notes-container');
const emptyState = document.getElementById('empty-state');
const btnRefresh = document.getElementById('btn-refresh');
const syncStatus = document.getElementById('sync-status');
const searchInput = document.getElementById('search-input');
const btnClearSearch = document.getElementById('btn-clear-search');
const btnResetFilters = document.getElementById('btn-reset-filters');
const filterButtons = document.querySelectorAll('.filter-btn');
const floatingActionBar = document.getElementById('floating-action-bar');
const selectionCount = document.getElementById('selection-count');
const btnPreviewTweet = document.getElementById('btn-preview-tweet');
const btnClearSelection = document.getElementById('btn-clear-selection');

// Modal Elements
const detailModal = document.getElementById('detail-modal');
const btnCloseModal = document.getElementById('btn-close-modal');
const modalTypeBadge = document.getElementById('modal-type-badge');
const modalDate = document.getElementById('modal-date');
const modalTitle = document.getElementById('modal-title');
const modalBodyContent = document.getElementById('modal-body-content');
const tweetTextarea = document.getElementById('tweet-textarea');
const tweetCharCounter = document.getElementById('tweet-char-counter');
const btnSendTweet = document.getElementById('btn-send-tweet');
const toastContainer = document.getElementById('toast-container');

// Initialize Application
document.addEventListener('DOMContentLoaded', () => {
    fetchReleaseNotes();
    setupEventListeners();
});

// Setup Event Listeners
function setupEventListeners() {
    // Refresh actions
    btnRefresh.addEventListener('click', () => fetchReleaseNotes(true));
    
    // Search actions
    searchInput.addEventListener('input', handleSearch);
    btnClearSearch.addEventListener('click', clearSearch);
    btnResetFilters.addEventListener('click', resetFilters);
    
    // Filter click handlers
    filterButtons.forEach(btn => {
        btn.addEventListener('click', (e) => {
            const filterValue = e.currentTarget.getAttribute('data-filter');
            setFilter(filterValue);
        });
    });
    
    // Selection toolbar actions
    btnClearSelection.addEventListener('click', deselectAll);
    btnPreviewTweet.addEventListener('click', () => {
        if (selectedNoteId) {
            const note = allReleaseNotes.find(n => n.id === selectedNoteId);
            if (note) openModal(note);
        }
    });
    
    // Modal actions
    btnCloseModal.addEventListener('click', closeModal);
    detailModal.addEventListener('click', (e) => {
        if (e.target === detailModal) closeModal();
    });
    
    // Live tweet editing character count
    tweetTextarea.addEventListener('input', updateTweetCharCount);
    
    // Send tweet from modal composer
    btnSendTweet.addEventListener('click', sendTweetFromModal);
}

// Fetch notes from Flask API
async function fetchReleaseNotes(forceRefresh = false) {
    try {
        setLoadingState(true);
        const url = forceRefresh ? '/api/release-notes?refresh=true' : '/api/release-notes';
        const response = await fetch(url);
        
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        
        const resData = await response.json();
        
        if (resData.status === 'success' || resData.status === 'fallback') {
            allReleaseNotes = resData.data;
            deselectAll(); // Reset selection on new fetch
            applyFiltersAndSearch();
            
            // Update Sync Status Text
            const lastUpdatedDate = new Date(resData.last_updated * 1000);
            const timeString = lastUpdatedDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
            syncStatus.textContent = `Updated at ${timeString}`;
            
            if (forceRefresh) {
                showToast('Release notes successfully refreshed!', 'success');
            }
        } else {
            throw new Error(resData.message || 'Unknown server error');
        }
    } catch (error) {
        console.error('Error fetching release notes:', error);
        showToast('Failed to sync release notes feed.', 'error');
        syncStatus.textContent = 'Failed to sync feed';
        renderEmptyState();
    } finally {
        setLoadingState(false);
    }
}

// Set Loading State Spinner
function setLoadingState(isLoading) {
    if (isLoading) {
        btnRefresh.classList.add('loading');
        btnRefresh.disabled = true;
        
        // Show skeleton loading loaders
        notesContainer.innerHTML = `
            <div class="skeleton-card"></div>
            <div class="skeleton-card"></div>
            <div class="skeleton-card"></div>
            <div class="skeleton-card"></div>
        `;
        emptyState.style.display = 'none';
        syncStatus.textContent = 'Syncing feed...';
    } else {
        btnRefresh.classList.remove('loading');
        btnRefresh.disabled = false;
    }
}

// Handle Search Event
function handleSearch(e) {
    currentSearchQuery = e.target.value.toLowerCase().trim();
    
    // Toggle clear search button visibility
    if (currentSearchQuery.length > 0) {
        btnClearSearch.style.display = 'flex';
    } else {
        btnClearSearch.style.display = 'none';
    }
    
    applyFiltersAndSearch();
}

function clearSearch() {
    searchInput.value = '';
    btnClearSearch.style.display = 'none';
    currentSearchQuery = '';
    applyFiltersAndSearch();
}

// Category filter trigger
function setFilter(filterType) {
    currentFilter = filterType;
    
    // Toggle active class on filter buttons
    filterButtons.forEach(btn => {
        if (btn.getAttribute('data-filter') === filterType) {
            btn.classList.add('active');
        } else {
            btn.classList.remove('active');
        }
    });
    
    applyFiltersAndSearch();
}

// Reset filters to default state
function resetFilters() {
    clearSearch();
    setFilter('All');
}

// Combine category filter and textual search query
function applyFiltersAndSearch() {
    filteredNotes = allReleaseNotes.filter(note => {
        // 1. Filter match
        const matchesFilter = (currentFilter === 'All' || note.type === currentFilter);
        
        // 2. Search query match
        const searchTarget = `${note.type} ${note.date} ${note.content_text}`.toLowerCase();
        const matchesSearch = searchTarget.includes(currentSearchQuery);
        
        return matchesFilter && matchesSearch;
    });
    
    renderNotesList();
}

// Render the grid of cards
function renderNotesList() {
    notesContainer.innerHTML = '';
    
    if (filteredNotes.length === 0) {
        renderEmptyState();
        return;
    }
    
    emptyState.style.display = 'none';
    
    filteredNotes.forEach(note => {
        const card = document.createElement('article');
        card.className = `release-card ${selectedNoteId === note.id ? 'selected' : ''}`;
        card.setAttribute('data-id', note.id);
        card.setAttribute('tabindex', '0'); // For accessibility
        
        // Custom color type badge class mapping
        const badgeClass = note.type.toLowerCase();
        
        card.innerHTML = `
            <div class="card-checkbox" aria-label="Select update"></div>
            
            <div class="card-header">
                <div class="card-meta">
                    <span class="type-badge ${badgeClass}">${note.type}</span>
                    <span class="card-date">${note.date}</span>
                </div>
            </div>
            
            <div class="card-body">
                ${note.content_html}
            </div>
            
            <div class="card-footer">
                <button class="btn-readmore" id="btn-readmore-${note.id}">Read Details</button>
                <button class="btn-card-tweet" id="btn-tweet-${note.id}" title="Share on Twitter/X">
                    <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor">
                        <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/>
                    </svg>
                    <span>Tweet</span>
                </button>
            </div>
        `;
        
        // Card click triggers selection (unless user clicks buttons inside the card)
        card.addEventListener('click', (e) => {
            const isButtonClick = e.target.closest('.btn-card-tweet') || e.target.closest('.btn-readmore') || e.target.tagName === 'A';
            if (isButtonClick) return;
            
            toggleNoteSelection(note.id);
        });
        
        // Read details button handler
        card.querySelector('.btn-readmore').addEventListener('click', () => {
            openModal(note);
        });
        
        // Directly tweet button handler
        card.querySelector('.btn-card-tweet').addEventListener('click', (e) => {
            e.stopPropagation();
            const tweetText = generateTweetText(note);
            openTweetIntent(tweetText);
        });
        
        notesContainer.appendChild(card);
    });
}

function renderEmptyState() {
    notesContainer.innerHTML = '';
    emptyState.style.display = 'flex';
}

// Select/Deselect Card logic
function toggleNoteSelection(noteId) {
    const prevSelectedId = selectedNoteId;
    
    if (selectedNoteId === noteId) {
        // Deselect if clicking the already selected card
        selectedNoteId = null;
    } else {
        // Select new card (single selection behavior)
        selectedNoteId = noteId;
    }
    
    // Update active classes in DOM instantly without a full redraw
    if (prevSelectedId) {
        const prevCard = document.querySelector(`.release-card[data-id="${prevSelectedId}"]`);
        if (prevCard) prevCard.classList.remove('selected');
    }
    
    if (selectedNoteId) {
        const newCard = document.querySelector(`.release-card[data-id="${selectedNoteId}"]`);
        if (newCard) newCard.classList.add('selected');
    }
    
    updateFloatingActionBar();
}

function deselectAll() {
    if (selectedNoteId) {
        const selectedCard = document.querySelector(`.release-card[data-id="${selectedNoteId}"]`);
        if (selectedCard) selectedCard.classList.remove('selected');
    }
    selectedNoteId = null;
    updateFloatingActionBar();
}

// Toggle Floating selection bar
function updateFloatingActionBar() {
    if (selectedNoteId) {
        const note = allReleaseNotes.find(n => n.id === selectedNoteId);
        if (note) {
            selectionCount.textContent = `Selected: BQ Update (${note.date} - ${note.type})`;
            floatingActionBar.classList.add('visible');
        }
    } else {
        floatingActionBar.classList.remove('visible');
    }
}

// Auto-truncate and format tweets to fit 280 characters limit
function generateTweetText(note) {
    const prefix = `BigQuery Update (${note.date}) - ${note.type}: `;
    const link = note.link ? ` ${note.link}` : '';
    
    // Character math: 280 (Twitter max) - prefix length - link length
    const maxTextLen = 280 - prefix.length - link.length;
    
    let cleanBody = note.content_text
        .replace(/\s+/g, ' ') // Collapse multiple whitespace/newlines
        .trim();
        
    if (cleanBody.length > maxTextLen) {
        // Truncate at maximum length - 3 (for ellipse)
        let truncated = cleanBody.substring(0, maxTextLen - 3);
        // Clean truncation at the last space boundary
        const lastSpace = truncated.lastIndexOf(' ');
        if (lastSpace > 0 && (truncated.length - lastSpace) < 20) {
            truncated = truncated.substring(0, lastSpace);
        }
        cleanBody = truncated + '...';
    }
    
    return `${prefix}${cleanBody}${link}`;
}

// Open Twitter Web Intent in a new tab
function openTweetIntent(tweetText) {
    const url = `https://twitter.com/intent/tweet?text=${encodeURIComponent(tweetText)}`;
    window.open(url, '_blank', 'width=550,height=420,menubar=no,toolbar=no,scrollbars=yes');
    showToast('Redirecting to Twitter/X...', 'info');
}

// Open Modal Detailed View with editable Tweet box
function openModal(note) {
    modalTypeBadge.className = `type-badge ${note.type.toLowerCase()}`;
    modalTypeBadge.textContent = note.type;
    modalDate.textContent = note.date;
    modalTitle.textContent = `BigQuery ${note.type} Update`;
    modalBodyContent.innerHTML = note.content_html;
    
    // Generate pre-filled tweet text for composer
    const prefilledTweet = generateTweetText(note);
    tweetTextarea.value = prefilledTweet;
    
    updateTweetCharCount();
    
    detailModal.classList.add('visible');
    detailModal.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden'; // Lock background scroll
}

function closeModal() {
    detailModal.classList.remove('visible');
    detailModal.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = ''; // Unlock background scroll
}

// Update Tweet Composer Character Count live
function updateTweetCharCount() {
    const textLen = tweetTextarea.value.length;
    const remaining = 280 - textLen;
    
    tweetCharCounter.textContent = remaining;
    
    // Color code based on proximity to limit
    tweetCharCounter.className = 'char-counter';
    if (remaining <= 20 && remaining >= 0) {
        tweetCharCounter.classList.add('warning');
    } else if (remaining < 0) {
        tweetCharCounter.classList.add('danger');
    }
    
    // Disable send button if empty or exceeded limit
    btnSendTweet.disabled = (textLen === 0 || remaining < 0);
}

// Handle Share click in modal
function sendTweetFromModal() {
    const text = tweetTextarea.value.trim();
    if (text.length > 0 && text.length <= 280) {
        openTweetIntent(text);
        closeModal();
    }
}

// Dynamic Toast Alert System
function showToast(message, type = 'success') {
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    
    // Select icon based on type
    let iconSvg = '';
    if (type === 'success') {
        iconSvg = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><path d="M22 4L12 14.01l-3-3"/></svg>`;
    } else if (type === 'error') {
        iconSvg = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>`;
    } else {
        iconSvg = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>`;
    }
    
    toast.innerHTML = `
        ${iconSvg}
        <span>${message}</span>
    `;
    
    toastContainer.appendChild(toast);
    
    // Trigger slide-in animation
    setTimeout(() => {
        toast.classList.add('show');
    }, 10);
    
    // Remove toast after duration
    setTimeout(() => {
        toast.classList.remove('show');
        setTimeout(() => {
            toast.remove();
        }, 300);
    }, 3000);
}

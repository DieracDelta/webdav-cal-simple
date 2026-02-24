/**
 * Calendar App - Main Application Logic
 */

class CalendarApp {
  constructor() {
    this.client = null;
    this.calendar = null;
    this.calendars = [];
    this.currentCalendar = null;
    this.currentEvent = null;

    this.initElements();
    this.initEventListeners();
    this.checkSavedCredentials();
  }

  initElements() {
    // Modals
    this.loginModal = document.getElementById('login-modal');
    this.eventModal = document.getElementById('event-modal');
    this.loadingSpinner = document.getElementById('loading');

    // App container
    this.app = document.getElementById('app');
    this.calendarContainer = document.getElementById('calendar-container');

    // Login form
    this.loginForm = document.getElementById('login-form');
    this.loginError = document.getElementById('login-error');
    this.caldavUrl = document.getElementById('caldav-url');
    this.username = document.getElementById('username');
    this.password = document.getElementById('password');

    // Calendar controls
    this.calendarSelect = document.getElementById('calendar-select');
    this.viewDayBtn = document.getElementById('view-day');
    this.viewWeekBtn = document.getElementById('view-week');
    this.viewMonthBtn = document.getElementById('view-month');
    this.navPrev = document.getElementById('nav-prev');
    this.navNext = document.getElementById('nav-next');
    this.navToday = document.getElementById('nav-today');
    this.currentRange = document.getElementById('current-range');
    this.newEventBtn = document.getElementById('new-event-btn');

    // Event form
    this.eventForm = document.getElementById('event-form');
    this.eventModalTitle = document.getElementById('event-modal-title');
    this.eventTitle = document.getElementById('event-title');
    this.eventStartDate = document.getElementById('event-start-date');
    this.eventStartTime = document.getElementById('event-start-time');
    this.eventEndDate = document.getElementById('event-end-date');
    this.eventEndTime = document.getElementById('event-end-time');
    this.eventDescription = document.getElementById('event-description');
    this.eventDeleteBtn = document.getElementById('event-delete-btn');
    this.eventCancelBtn = document.getElementById('event-cancel-btn');
  }

  initEventListeners() {
    // Login form
    this.loginForm.addEventListener('submit', (e) => this.handleLogin(e));

    // View toggle
    this.viewDayBtn.addEventListener('click', () => this.setView('day'));
    this.viewWeekBtn.addEventListener('click', () => this.setView('week'));
    this.viewMonthBtn.addEventListener('click', () => this.setView('month'));

    // Navigation - must reload events after navigating
    this.navPrev.addEventListener('click', () => {
      this.calendar?.navigatePrev();
      this.loadEvents();
    });
    this.navNext.addEventListener('click', () => {
      this.calendar?.navigateNext();
      this.loadEvents();
    });
    this.navToday.addEventListener('click', () => {
      this.calendar?.goToToday();
      this.loadEvents();
    });

    // Calendar selection
    this.calendarSelect.addEventListener('change', () => this.handleCalendarChange());

    // New event
    this.newEventBtn.addEventListener('click', () => this.showEventModal());

    // Event form
    this.eventForm.addEventListener('submit', (e) => this.handleEventSubmit(e));
    this.eventCancelBtn.addEventListener('click', () => this.hideEventModal());
    this.eventDeleteBtn.addEventListener('click', () => this.handleEventDelete());

    // Close modal on backdrop click
    this.eventModal.addEventListener('click', (e) => {
      if (e.target === this.eventModal) this.hideEventModal();
    });
  }

  checkSavedCredentials() {
    const saved = localStorage.getItem('caldav_credentials');
    if (saved) {
      try {
        const { url, username, password } = JSON.parse(saved);
        this.caldavUrl.value = url;
        this.username.value = username;
        this.password.value = password;
        // Auto-login with saved credentials
        this.doLogin(url, username, password);
      } catch (e) {
        console.error('Failed to parse saved credentials');
      }
    }
  }

  async handleLogin(e) {
    e.preventDefault();
    const url = this.caldavUrl.value.trim();
    const username = this.username.value.trim();
    const password = this.password.value;

    await this.doLogin(url, username, password);
  }

  async doLogin(url, username, password) {
    this.showLoading();
    this.loginError.classList.add('hidden');

    try {
      this.client = new CalDAVClient(url, username, password);
      const connected = await this.client.testConnection();

      if (!connected) {
        throw new Error('Connection test failed');
      }

      // Save credentials
      localStorage.setItem('caldav_credentials', JSON.stringify({ url, username, password }));

      // Load calendars
      await this.loadCalendars();

      // Initialize calendar renderer
      this.calendar = new CalendarRenderer(this.calendarContainer);
      this.calendar.onEventClick = (event) => this.showEventModal(event);
      this.calendar.onSlotClick = (date) => this.showEventModal(null, date);

      // Show app
      this.loginModal.classList.add('hidden');
      this.app.classList.remove('hidden');

      // Load events
      await this.loadEvents();
      this.updateRangeDisplay();

    } catch (error) {
      console.error('Login failed:', error);
      this.loginError.textContent = error.message || 'Failed to connect to CalDAV server';
      this.loginError.classList.remove('hidden');
      localStorage.removeItem('caldav_credentials');
    } finally {
      this.hideLoading();
    }
  }

  async loadCalendars() {
    this.calendars = await this.client.getCalendars();

    this.calendarSelect.innerHTML = '';
    this.calendars.forEach((cal, index) => {
      const option = document.createElement('option');
      option.value = cal.href;
      option.textContent = cal.name;
      this.calendarSelect.appendChild(option);
    });

    if (this.calendars.length > 0) {
      this.currentCalendar = this.calendars[0];
    }
  }

  async loadEvents() {
    if (!this.calendars.length || !this.calendar) return;

    this.showLoading();
    try {
      const { start, end } = this.calendar.getDateRange();
      // Expand range to catch multi-day events
      const rangeStart = new Date(start);
      rangeStart.setDate(rangeStart.getDate() - 7);
      const rangeEnd = new Date(end);
      rangeEnd.setDate(rangeEnd.getDate() + 7);

      // Fetch events from ALL calendars and merge
      const allEvents = [];
      for (const cal of this.calendars) {
        try {
          const events = await this.client.getEvents(cal.href, rangeStart, rangeEnd);
          // Tag each event with its source calendar for identification
          events.forEach(e => e.calendarHref = cal.href);
          allEvents.push(...events);
        } catch (e) {
          console.warn(`Failed to load events from ${cal.name}:`, e);
        }
      }

      this.calendar.setEvents(allEvents);
      this.updateRangeDisplay();
    } catch (error) {
      console.error('Failed to load events:', error);
    } finally {
      this.hideLoading();
    }
  }

  handleCalendarChange() {
    const href = this.calendarSelect.value;
    this.currentCalendar = this.calendars.find(c => c.href === href);
    this.loadEvents();
  }

  setView(view) {
    // Reset all buttons to inactive state
    [this.viewDayBtn, this.viewWeekBtn, this.viewMonthBtn].forEach(btn => {
      btn.classList.remove('bg-gruvbox-blue', 'text-gruvbox-bg');
      btn.classList.add('text-gruvbox-fg', 'hover:bg-gruvbox-bg3');
    });

    // Set active button
    const activeBtn = view === 'day' ? this.viewDayBtn : view === 'week' ? this.viewWeekBtn : this.viewMonthBtn;
    activeBtn.classList.add('bg-gruvbox-blue', 'text-gruvbox-bg');
    activeBtn.classList.remove('text-gruvbox-fg', 'hover:bg-gruvbox-bg3');

    this.calendar?.setView(view);
    this.loadEvents();
  }

  updateRangeDisplay() {
    if (this.calendar) {
      this.currentRange.textContent = this.calendar.getDisplayRange();
    }
  }

  showEventModal(event = null, defaultDate = null) {
    this.currentEvent = event;

    if (event) {
      // Edit mode
      this.eventModalTitle.textContent = 'Edit Event';
      this.eventTitle.value = event.title || '';
      this.eventDescription.value = event.description || '';

      if (event.start) {
        this.eventStartDate.value = this.formatDateForInput(event.start);
        this.eventStartTime.value = this.formatTimeForInput(event.start);
      }
      if (event.end) {
        this.eventEndDate.value = this.formatDateForInput(event.end);
        this.eventEndTime.value = this.formatTimeForInput(event.end);
      }

      this.eventDeleteBtn.classList.remove('hidden');
    } else {
      // Create mode
      this.eventModalTitle.textContent = 'New Event';
      this.eventTitle.value = '';
      this.eventDescription.value = '';

      const startDate = defaultDate || new Date();
      const endDate = new Date(startDate);
      endDate.setHours(endDate.getHours() + 1);

      this.eventStartDate.value = this.formatDateForInput(startDate);
      this.eventStartTime.value = this.formatTimeForInput(startDate);
      this.eventEndDate.value = this.formatDateForInput(endDate);
      this.eventEndTime.value = this.formatTimeForInput(endDate);

      this.eventDeleteBtn.classList.add('hidden');
    }

    this.eventModal.classList.remove('hidden');
    this.eventTitle.focus();
  }

  hideEventModal() {
    this.eventModal.classList.add('hidden');
    this.currentEvent = null;
  }

  formatDateForInput(date) {
    const d = new Date(date);
    return d.toISOString().split('T')[0];
  }

  formatTimeForInput(date) {
    const d = new Date(date);
    return d.toTimeString().slice(0, 5);
  }

  parseDateTime(dateStr, timeStr) {
    const [year, month, day] = dateStr.split('-').map(Number);
    const [hour, minute] = timeStr.split(':').map(Number);
    return new Date(year, month - 1, day, hour, minute);
  }

  async handleEventSubmit(e) {
    e.preventDefault();

    const title = this.eventTitle.value.trim();
    const description = this.eventDescription.value.trim();
    const start = this.parseDateTime(this.eventStartDate.value, this.eventStartTime.value);
    const end = this.parseDateTime(this.eventEndDate.value, this.eventEndTime.value);

    if (end <= start) {
      alert('End time must be after start time');
      return;
    }

    this.showLoading();
    try {
      if (this.currentEvent) {
        // Update existing event
        const updatedEvent = {
          ...this.currentEvent,
          title,
          description,
          start,
          end,
        };
        await this.client.updateEvent(updatedEvent);
      } else {
        // Create new event
        const newEvent = {
          title,
          description,
          start,
          end,
        };
        await this.client.createEvent(this.currentCalendar.href, newEvent);
      }

      this.hideEventModal();
      await this.loadEvents();
    } catch (error) {
      console.error('Failed to save event:', error);
      alert('Failed to save event: ' + error.message);
    } finally {
      this.hideLoading();
    }
  }

  async handleEventDelete() {
    if (!this.currentEvent) return;

    if (!confirm('Are you sure you want to delete this event?')) {
      return;
    }

    this.showLoading();
    try {
      await this.client.deleteEvent(this.currentEvent);
      this.hideEventModal();
      await this.loadEvents();
    } catch (error) {
      console.error('Failed to delete event:', error);
      alert('Failed to delete event: ' + error.message);
    } finally {
      this.hideLoading();
    }
  }

  showLoading() {
    this.loadingSpinner.classList.remove('hidden');
  }

  hideLoading() {
    this.loadingSpinner.classList.add('hidden');
  }
}

// Initialize app when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
  window.app = new CalendarApp();
});

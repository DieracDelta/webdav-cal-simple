/**
 * Calendar View Renderer
 * Handles week and month view rendering
 */

class CalendarRenderer {
  constructor(container) {
    this.container = container;
    this.view = 'week'; // 'week' or 'month'
    this.currentDate = new Date();
    this.events = [];
    this.onEventClick = null;
    this.onSlotClick = null;
    this.eventColors = ['blue', 'green', 'yellow', 'orange', 'purple', 'aqua'];
    this.timeUpdateInterval = null;
    this.weekDays = []; // Store current week's days for time indicator updates

    // Start the time indicator update interval
    this.startTimeUpdater();
  }

  startTimeUpdater() {
    // Update time indicator every minute
    this.timeUpdateInterval = setInterval(() => {
      this.updateTimeIndicator();
    }, 60000); // 60 seconds
  }

  updateTimeIndicator() {
    const timeLineEl = this.container.querySelector('.current-time-line');
    if (!timeLineEl || this.view !== 'week') return;

    const now = new Date();
    const nowDayIndex = this.weekDays.findIndex(d =>
      d.getDate() === now.getDate() &&
      d.getMonth() === now.getMonth() &&
      d.getFullYear() === now.getFullYear()
    );

    if (nowDayIndex !== -1) {
      const nowMinutes = now.getHours() * 60 + now.getMinutes();
      const top = (nowMinutes / 60) * 48;
      const left = (nowDayIndex / 7) * 100;
      const width = 100 / 7;

      timeLineEl.style.top = `${top}px`;
      timeLineEl.style.left = `${left}%`;
      timeLineEl.style.width = `${width}%`;
      timeLineEl.style.display = 'block';
    } else {
      timeLineEl.style.display = 'none';
    }
  }

  setView(view) {
    this.view = view;
    this.render();
  }

  setDate(date) {
    this.currentDate = date;
    this.render();
  }

  setEvents(events) {
    this.events = events;
    this.render();
  }

  navigatePrev() {
    if (this.view === 'day') {
      this.currentDate.setDate(this.currentDate.getDate() - 1);
    } else if (this.view === 'week') {
      this.currentDate.setDate(this.currentDate.getDate() - 7);
    } else {
      this.currentDate.setMonth(this.currentDate.getMonth() - 1);
    }
    this.render();
  }

  navigateNext() {
    if (this.view === 'day') {
      this.currentDate.setDate(this.currentDate.getDate() + 1);
    } else if (this.view === 'week') {
      this.currentDate.setDate(this.currentDate.getDate() + 7);
    } else {
      this.currentDate.setMonth(this.currentDate.getMonth() + 1);
    }
    this.render();
  }

  goToToday() {
    this.currentDate = new Date();
    this.render();
  }

  getDateRange() {
    if (this.view === 'day') {
      const start = new Date(this.currentDate);
      start.setHours(0, 0, 0, 0);
      const end = new Date(this.currentDate);
      end.setHours(23, 59, 59, 999);
      return { start, end };
    } else if (this.view === 'week') {
      const start = this.getWeekStart(this.currentDate);
      const end = new Date(start);
      end.setDate(end.getDate() + 7);
      return { start, end };
    } else {
      const start = new Date(this.currentDate.getFullYear(), this.currentDate.getMonth(), 1);
      const end = new Date(this.currentDate.getFullYear(), this.currentDate.getMonth() + 1, 0, 23, 59, 59);
      return { start, end };
    }
  }

  getDisplayRange() {
    const { start, end } = this.getDateRange();
    const options = { month: 'long', year: 'numeric' };

    if (this.view === 'day') {
      return this.currentDate.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
    } else if (this.view === 'week') {
      const endDate = new Date(end);
      endDate.setDate(endDate.getDate() - 1);

      if (start.getMonth() === endDate.getMonth()) {
        return `${start.toLocaleDateString('en-US', options)}`;
      } else {
        return `${start.toLocaleDateString('en-US', { month: 'short' })} - ${endDate.toLocaleDateString('en-US', { month: 'short', year: 'numeric' })}`;
      }
    } else {
      return this.currentDate.toLocaleDateString('en-US', options);
    }
  }

  getWeekStart(date) {
    const d = new Date(date);
    const day = d.getDay();
    d.setDate(d.getDate() - day);
    d.setHours(0, 0, 0, 0);
    return d;
  }

  render() {
    if (this.view === 'day') {
      this.renderDayView();
    } else if (this.view === 'week') {
      this.renderWeekView();
    } else {
      this.renderMonthView();
    }
  }

  renderDayView() {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const dayStart = new Date(this.currentDate);
    dayStart.setHours(0, 0, 0, 0);
    const dayEnd = new Date(this.currentDate);
    dayEnd.setHours(23, 59, 59, 999);

    const isToday = dayStart.getTime() === today.getTime();
    const dayName = this.currentDate.toLocaleDateString('en-US', { weekday: 'long' });
    const dateStr = this.currentDate.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });

    // Get events for this day and sort by start time
    const dayEvents = this.events.filter(event => {
      if (!event.start || !event.end) return false;
      const eventStart = new Date(event.start);
      const eventEnd = new Date(event.end);
      return eventStart <= dayEnd && eventEnd >= dayStart;
    }).sort((a, b) => new Date(a.start) - new Date(b.start));

    let html = `
      <div class="day-view-container p-4">
        <div class="day-view-header mb-4">
          <h2 class="text-2xl font-bold ${isToday ? 'text-gruvbox-blue' : 'text-gruvbox-fg'}">${dayName}</h2>
          <p class="text-gruvbox-gray">${dateStr}</p>
        </div>
        <div class="day-events-list">
    `;

    if (dayEvents.length === 0) {
      html += `
        <div class="text-gruvbox-gray text-center py-8">
          No events scheduled for this day
        </div>
      `;
    } else {
      dayEvents.forEach((event, i) => {
        const eventStart = new Date(event.start);
        const eventEnd = new Date(event.end);
        const colorClass = this.eventColors[this.events.indexOf(event) % this.eventColors.length];

        const startTime = eventStart.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
        const endTime = eventEnd.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

        // Convert URLs in description to clickable links
        let descriptionHtml = '';
        if (event.description) {
          descriptionHtml = this.escapeHtml(event.description)
            .replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener noreferrer" class="day-event-link">$1</a>');
        }

        html += `
          <div class="day-event color-${colorClass}" data-event-index="${this.events.indexOf(event)}">
            <div class="day-event-time">${startTime} - ${endTime}</div>
            <div class="day-event-title">${this.escapeHtml(event.title || 'Untitled')}</div>
            ${descriptionHtml ? `<div class="day-event-description">${descriptionHtml}</div>` : ''}
          </div>
        `;
      });
    }

    html += `
        </div>
      </div>
    `;

    this.container.innerHTML = html;
    this.attachEventListeners();
  }

  renderWeekView() {
    const weekStart = this.getWeekStart(this.currentDate);
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const days = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(weekStart);
      d.setDate(d.getDate() + i);
      days.push(d);
    }
    // Store days for time indicator updates
    this.weekDays = days;

    const hours = [];
    for (let h = 0; h < 24; h++) {
      hours.push(h);
    }

    let html = `
      <div class="calendar-grid" style="grid-template-columns: 60px repeat(7, 1fr);">
        <!-- Header row -->
        <div class="calendar-header-cell"></div>
    `;

    // Day headers
    const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    days.forEach((day, i) => {
      const isToday = day.getTime() === today.getTime();
      const dateStr = day.getDate();
      html += `
        <div class="calendar-header-cell ${isToday ? 'text-gruvbox-blue' : ''}">
          <div class="text-xs text-gruvbox-gray">${dayNames[i]}</div>
          <div class="text-lg ${isToday ? 'font-bold' : ''}">${dateStr}</div>
        </div>
      `;
    });

    // Time grid
    html += `</div><div class="relative overflow-auto" style="max-height: calc(100vh - 200px);">
      <div class="calendar-grid" style="grid-template-columns: 60px repeat(7, 1fr);">
    `;

    hours.forEach(hour => {
      // Time label
      const timeStr = hour === 0 ? '12 AM' : hour < 12 ? `${hour} AM` : hour === 12 ? '12 PM' : `${hour - 12} PM`;
      html += `<div class="calendar-time-cell">${timeStr}</div>`;

      // Day columns
      days.forEach((day, dayIndex) => {
        const slotDate = new Date(day);
        slotDate.setHours(hour, 0, 0, 0);

        html += `
          <div class="week-time-slot hour-mark"
               data-date="${slotDate.toISOString()}"
               data-day="${dayIndex}"
               data-hour="${hour}">
          </div>
        `;
      });
    });

    html += '</div>';

    // Event overlay
    html += '<div class="absolute inset-0 pointer-events-none" style="left: 60px;">';

    // Render events
    this.events.forEach((event, eventIndex) => {
      if (!event.start || !event.end) return;

      const eventStart = new Date(event.start);
      const eventEnd = new Date(event.end);

      days.forEach((day, dayIndex) => {
        const dayStart = new Date(day);
        dayStart.setHours(0, 0, 0, 0);
        const dayEnd = new Date(day);
        dayEnd.setHours(23, 59, 59, 999);

        // Check if event overlaps with this day
        if (eventStart <= dayEnd && eventEnd >= dayStart) {
          const displayStart = eventStart < dayStart ? dayStart : eventStart;
          const displayEnd = eventEnd > dayEnd ? dayEnd : eventEnd;

          const startMinutes = displayStart.getHours() * 60 + displayStart.getMinutes();
          const endMinutes = displayEnd.getHours() * 60 + displayEnd.getMinutes();
          const duration = endMinutes - startMinutes;

          const top = (startMinutes / 60) * 48; // 48px per hour (border-box: height includes border)
          const height = Math.max((duration / 60) * 48, 20);
          const left = (dayIndex / 7) * 100;
          const width = 100 / 7;

          const colorClass = this.eventColors[eventIndex % this.eventColors.length];

          html += `
            <div class="calendar-event color-${colorClass} pointer-events-auto"
                 data-event-index="${eventIndex}"
                 style="top: ${top}px; height: ${height}px; left: ${left}%; width: calc(${width}% - 4px);">
              ${this.escapeHtml(event.title || 'Untitled')}
            </div>
          `;
        }
      });
    });

    // Current time indicator
    const now = new Date();
    const nowDayIndex = days.findIndex(d =>
      d.getDate() === now.getDate() &&
      d.getMonth() === now.getMonth() &&
      d.getFullYear() === now.getFullYear()
    );

    if (nowDayIndex !== -1) {
      const nowMinutes = now.getHours() * 60 + now.getMinutes();
      const top = (nowMinutes / 60) * 48;
      const left = (nowDayIndex / 7) * 100;
      const width = 100 / 7;

      html += `
        <div class="current-time-line" style="top: ${top}px; left: ${left}%; width: ${width}%;"></div>
      `;
    }

    html += '</div></div>';

    this.container.innerHTML = html;
    this.attachEventListeners();
  }

  renderMonthView() {
    const year = this.currentDate.getFullYear();
    const month = this.currentDate.getMonth();

    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);
    const startDay = firstDay.getDay();
    const daysInMonth = lastDay.getDate();

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    // Calculate total cells needed (6 rows max)
    const totalCells = Math.ceil((startDay + daysInMonth) / 7) * 7;

    let html = `
      <div class="calendar-grid" style="grid-template-columns: repeat(7, 1fr);">
    `;

    // Day headers
    const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    dayNames.forEach(name => {
      html += `<div class="calendar-header-cell">${name}</div>`;
    });

    // Day cells
    for (let i = 0; i < totalCells; i++) {
      const dayNum = i - startDay + 1;
      const isCurrentMonth = dayNum > 0 && dayNum <= daysInMonth;

      let cellDate = null;
      let displayNum = '';

      if (isCurrentMonth) {
        cellDate = new Date(year, month, dayNum);
        displayNum = dayNum;
      } else if (dayNum <= 0) {
        // Previous month
        const prevMonth = new Date(year, month, 0);
        const prevDay = prevMonth.getDate() + dayNum;
        cellDate = new Date(year, month - 1, prevDay);
        displayNum = prevDay;
      } else {
        // Next month
        const nextDay = dayNum - daysInMonth;
        cellDate = new Date(year, month + 1, nextDay);
        displayNum = nextDay;
      }

      const isToday = cellDate && cellDate.getTime() === today.getTime();
      const dimmed = !isCurrentMonth;

      html += `
        <div class="calendar-day-cell ${isToday ? 'today' : ''} ${dimmed ? 'opacity-40' : ''}"
             data-date="${cellDate ? cellDate.toISOString() : ''}">
          <span class="calendar-day-number">${displayNum}</span>
          <div class="pt-6 px-1">
      `;

      // Add events for this day
      if (cellDate) {
        const dayStart = new Date(cellDate);
        dayStart.setHours(0, 0, 0, 0);
        const dayEnd = new Date(cellDate);
        dayEnd.setHours(23, 59, 59, 999);

        let eventCount = 0;
        this.events.forEach((event, eventIndex) => {
          if (!event.start || !event.end) return;

          const eventStart = new Date(event.start);
          const eventEnd = new Date(event.end);

          if (eventStart <= dayEnd && eventEnd >= dayStart) {
            eventCount++;
            if (eventCount <= 3) {
              const colorClass = this.eventColors[eventIndex % this.eventColors.length];
              const timeStr = eventStart.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

              html += `
                <div class="month-event color-${colorClass}" data-event-index="${eventIndex}">
                  ${timeStr} ${this.escapeHtml(event.title || 'Untitled')}
                </div>
              `;
            }
          }
        });

        if (eventCount > 3) {
          html += `<div class="text-xs text-gruvbox-gray px-1">+${eventCount - 3} more</div>`;
        }
      }

      html += '</div></div>';
    }

    html += '</div>';

    this.container.innerHTML = html;
    this.attachEventListeners();
  }

  attachEventListeners() {
    // Event click handlers
    this.container.querySelectorAll('[data-event-index]').forEach(el => {
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        const index = parseInt(el.dataset.eventIndex);
        if (this.onEventClick && this.events[index]) {
          this.onEventClick(this.events[index]);
        }
      });
    });

    // Slot/day click handlers for creating events
    if (this.view === 'day') {
      // In day view, clicking on the container (not on an event) creates a new event
      this.container.querySelector('.day-events-list')?.addEventListener('click', (e) => {
        if (e.target.closest('[data-event-index]')) return;
        if (this.onSlotClick) {
          const date = new Date(this.currentDate);
          date.setHours(9, 0, 0, 0);
          this.onSlotClick(date);
        }
      });
    } else if (this.view === 'week') {
      this.container.querySelectorAll('.week-time-slot').forEach(el => {
        el.addEventListener('click', () => {
          if (this.onSlotClick) {
            const date = new Date(el.dataset.date);
            this.onSlotClick(date);
          }
        });
      });
    } else {
      this.container.querySelectorAll('.calendar-day-cell').forEach(el => {
        el.addEventListener('click', (e) => {
          if (e.target.closest('[data-event-index]')) return;
          if (this.onSlotClick && el.dataset.date) {
            const date = new Date(el.dataset.date);
            date.setHours(9, 0, 0, 0); // Default to 9 AM
            this.onSlotClick(date);
          }
        });
      });
    }
  }

  escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }
}

// Export for use in other modules
window.CalendarRenderer = CalendarRenderer;

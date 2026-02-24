/**
 * CalDAV Client for Radicale
 * Handles all CalDAV protocol operations
 */

class CalDAVClient {
  constructor(baseUrl, username, password) {
    this.baseUrl = baseUrl.endsWith('/') ? baseUrl : baseUrl + '/';
    this.username = username;
    this.password = password;
    this.authHeader = 'Basic ' + btoa(username + ':' + password);
  }

  /**
   * Make an authenticated request to the CalDAV server
   */
  async request(method, path, body = null, headers = {}) {
    const url = this.baseUrl + path.replace(/^\//, '');
    const defaultHeaders = {
      'Authorization': this.authHeader,
    };

    if (body) {
      defaultHeaders['Content-Type'] = method === 'PUT' ? 'text/calendar; charset=utf-8' : 'application/xml; charset=utf-8';
    }

    const response = await fetch(url, {
      method,
      headers: { ...defaultHeaders, ...headers },
      body,
      credentials: 'omit',  // Prevent browser from showing auth popup
    });

    if (!response.ok && response.status !== 207) {
      if (response.status === 401) {
        throw new Error('Authentication failed. Check your username and password.');
      }
      throw new Error(`CalDAV request failed: ${response.status} ${response.statusText}`);
    }

    return response;
  }

  /**
   * Test connection and authentication
   */
  async testConnection() {
    const response = await this.request('PROPFIND', this.username + '/', null, { 'Depth': '0' });
    return response.ok || response.status === 207;
  }

  /**
   * Get list of calendars for the user
   */
  async getCalendars() {
    const body = `<?xml version="1.0" encoding="utf-8"?>
<propfind xmlns="DAV:" xmlns:C="urn:ietf:params:xml:ns:caldav">
  <prop>
    <resourcetype/>
    <displayname/>
    <C:supported-calendar-component-set/>
  </prop>
</propfind>`;

    const response = await this.request('PROPFIND', this.username + '/', body, { 'Depth': '1' });
    const text = await response.text();
    return this.parseCalendars(text);
  }

  /**
   * Parse calendar list from PROPFIND response
   */
  parseCalendars(xml) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xml, 'text/xml');
    const responses = doc.querySelectorAll('response');
    const calendars = [];

    responses.forEach(resp => {
      const href = resp.querySelector('href')?.textContent || '';
      const resourceType = resp.querySelector('resourcetype');
      const isCalendar = resourceType?.querySelector('calendar');

      if (isCalendar && href !== `/${this.username}/` && href !== `${this.baseUrl}${this.username}/`) {
        const displayName = resp.querySelector('displayname')?.textContent || href.split('/').filter(Boolean).pop();
        calendars.push({
          href: href.replace(this.baseUrl, '/').replace(/^\/+/, ''),
          name: displayName,
        });
      }
    });

    return calendars;
  }

  /**
   * Get events from a calendar within a date range
   */
  async getEvents(calendarPath, startDate, endDate) {
    const start = this.formatDateUTC(startDate);
    const end = this.formatDateUTC(endDate);

    const body = `<?xml version="1.0" encoding="utf-8"?>
<C:calendar-query xmlns="DAV:" xmlns:C="urn:ietf:params:xml:ns:caldav">
  <prop>
    <getetag/>
    <C:calendar-data/>
  </prop>
  <C:filter>
    <C:comp-filter name="VCALENDAR">
      <C:comp-filter name="VEVENT">
        <C:time-range start="${start}" end="${end}"/>
      </C:comp-filter>
    </C:comp-filter>
  </C:filter>
</C:calendar-query>`;

    const response = await this.request('REPORT', calendarPath, body, { 'Depth': '1' });
    const text = await response.text();
    const events = this.parseEvents(text);
    // Expand recurring events within the requested date range
    return this.expandRecurringEvents(events, startDate, endDate);
  }

  /**
   * Parse events from REPORT response
   */
  parseEvents(xml) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xml, 'text/xml');
    const responses = doc.querySelectorAll('response');
    const events = [];

    responses.forEach(resp => {
      const href = resp.querySelector('href')?.textContent || '';
      const calendarData = resp.querySelector('calendar-data')?.textContent;
      const etag = resp.querySelector('getetag')?.textContent;

      if (calendarData) {
        const event = this.parseICS(calendarData);
        if (event) {
          event.href = href;
          event.etag = etag;
          events.push(event);
        }
      }
    });

    return events;
  }

  /**
   * Parse an ICS/iCalendar string into an event object
   */
  parseICS(ics) {
    const lines = ics.split(/\r?\n/);
    const event = {};
    let inEvent = false;

    for (let i = 0; i < lines.length; i++) {
      let line = lines[i];

      // Handle line folding (continuation)
      while (i + 1 < lines.length && (lines[i + 1].startsWith(' ') || lines[i + 1].startsWith('\t'))) {
        line += lines[i + 1].substring(1);
        i++;
      }

      if (line === 'BEGIN:VEVENT') {
        inEvent = true;
        continue;
      }
      if (line === 'END:VEVENT') {
        break;
      }

      if (inEvent) {
        const colonIndex = line.indexOf(':');
        if (colonIndex === -1) continue;

        let key = line.substring(0, colonIndex);
        const value = line.substring(colonIndex + 1);

        // Handle parameters (e.g., DTSTART;VALUE=DATE:20260101)
        const semicolonIndex = key.indexOf(';');
        if (semicolonIndex !== -1) {
          key = key.substring(0, semicolonIndex);
        }

        switch (key) {
          case 'UID':
            event.uid = value;
            break;
          case 'SUMMARY':
            event.title = this.unescapeICS(value);
            break;
          case 'DESCRIPTION':
            event.description = this.unescapeICS(value);
            break;
          case 'DTSTART':
            event.start = this.parseICSDate(value);
            break;
          case 'DTEND':
            event.end = this.parseICSDate(value);
            break;
          case 'LOCATION':
            event.location = this.unescapeICS(value);
            break;
          case 'RRULE':
            event.rrule = value;
            break;
          case 'EXDATE':
            // Can be comma-separated list of dates
            if (!event.exdates) event.exdates = [];
            value.split(',').forEach(d => {
              const parsed = this.parseICSDate(d.trim());
              if (parsed) event.exdates.push(parsed.getTime());
            });
            break;
        }
      }
    }

    return event.uid ? event : null;
  }

  /**
   * Check if a date is excluded by EXDATE list
   */
  isDateExcluded(date, exdates) {
    if (!exdates || !exdates.length) return false;
    return exdates.some(exdate => {
      const exdateDate = new Date(exdate);
      return exdateDate.getFullYear() === date.getFullYear() &&
             exdateDate.getMonth() === date.getMonth() &&
             exdateDate.getDate() === date.getDate();
    });
  }

  /**
   * Expand recurring events within a date range
   */
  expandRecurringEvents(events, rangeStart, rangeEnd) {
    const expanded = [];
    const start = new Date(rangeStart);
    const end = new Date(rangeEnd);

    events.forEach(event => {
      try {
        if (!event.rrule) {
          // Non-recurring event, include as-is
          expanded.push(event);
          return;
        }

        if (!event.start) {
          console.warn('Event missing start date:', event);
          return;
        }

        // Parse RRULE
        const rruleParts = {};
        event.rrule.split(';').forEach(part => {
          const eqIndex = part.indexOf('=');
          if (eqIndex > 0) {
            rruleParts[part.substring(0, eqIndex)] = part.substring(eqIndex + 1);
          }
        });

        // Calculate event duration
        const duration = event.end ? event.end.getTime() - event.start.getTime() : 3600000;

        // Parse UNTIL date if present
        let until = new Date(end);
        if (rruleParts.UNTIL) {
          const untilDate = this.parseICSDate(rruleParts.UNTIL);
          if (untilDate && untilDate.getTime() < end.getTime()) {
            until = untilDate;
          }
        }

        const eventHour = event.start.getHours();
        const eventMinute = event.start.getMinutes();

        // Handle WEEKLY frequency with BYDAY
        if (rruleParts.FREQ === 'WEEKLY' && rruleParts.BYDAY) {
          const dayMap = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };
          const days = rruleParts.BYDAY.split(',').map(d => dayMap[d]).filter(d => d !== undefined);

          if (days.length === 0) {
            expanded.push(event);
            return;
          }

          // Start from event's original start date
          let weekStart = new Date(event.start);
          weekStart.setHours(0, 0, 0, 0);
          weekStart.setDate(weekStart.getDate() - weekStart.getDay()); // Go to Sunday

          // Iterate through weeks
          let safetyCounter = 0;
          while (weekStart.getTime() <= until.getTime() && safetyCounter < 520) { // max ~10 years
            safetyCounter++;

            days.forEach(dayOfWeek => {
              const instanceStart = new Date(weekStart);
              instanceStart.setDate(weekStart.getDate() + dayOfWeek);
              instanceStart.setHours(eventHour, eventMinute, 0, 0);

              // Check if instance is within query range and not before event started
              if (instanceStart.getTime() >= event.start.getTime() &&
                  instanceStart.getTime() >= start.getTime() &&
                  instanceStart.getTime() <= until.getTime()) {

                if (!this.isDateExcluded(instanceStart, event.exdates)) {
                  const instanceEnd = new Date(instanceStart.getTime() + duration);
                  expanded.push({
                    ...event,
                    start: instanceStart,
                    end: instanceEnd,
                    isRecurrenceInstance: true,
                    originalStart: event.start,
                  });
                }
              }
            });

            weekStart.setDate(weekStart.getDate() + 7);
          }
        } else if (rruleParts.FREQ === 'DAILY') {
          let current = new Date(Math.max(start.getTime(), event.start.getTime()));
          current.setHours(eventHour, eventMinute, 0, 0);

          let safetyCounter = 0;
          while (current.getTime() <= until.getTime() && safetyCounter < 3650) { // max 10 years
            safetyCounter++;

            if (current.getTime() >= start.getTime()) {
              if (!this.isDateExcluded(current, event.exdates)) {
                const instanceEnd = new Date(current.getTime() + duration);
                expanded.push({
                  ...event,
                  start: new Date(current),
                  end: instanceEnd,
                  isRecurrenceInstance: true,
                  originalStart: event.start,
                });
              }
            }
            current.setDate(current.getDate() + 1);
          }
        } else {
          // Unsupported RRULE, include original event
          expanded.push(event);
        }
      } catch (err) {
        console.error('Error expanding event:', event, err);
        // Include original event on error
        expanded.push(event);
      }
    });

    return expanded;
  }

  /**
   * Parse an ICS date string
   */
  parseICSDate(value) {
    // Format: 20260129T090000Z or 20260129T090000 or 20260129
    const match = value.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/);
    if (!match) return null;

    const [, year, month, day, hour = '00', minute = '00', second = '00', isUTC] = match;

    if (isUTC) {
      return new Date(Date.UTC(
        parseInt(year), parseInt(month) - 1, parseInt(day),
        parseInt(hour), parseInt(minute), parseInt(second)
      ));
    } else {
      return new Date(
        parseInt(year), parseInt(month) - 1, parseInt(day),
        parseInt(hour), parseInt(minute), parseInt(second)
      );
    }
  }

  /**
   * Unescape ICS text values
   */
  unescapeICS(text) {
    return text
      .replace(/\\n/g, '\n')
      .replace(/\\,/g, ',')
      .replace(/\\;/g, ';')
      .replace(/\\\\/g, '\\');
  }

  /**
   * Escape text for ICS
   */
  escapeICS(text) {
    return text
      .replace(/\\/g, '\\\\')
      .replace(/;/g, '\\;')
      .replace(/,/g, '\\,')
      .replace(/\n/g, '\\n');
  }

  /**
   * Format date for CalDAV time-range queries
   */
  formatDateUTC(date) {
    return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  }

  /**
   * Format date for ICS
   */
  formatICSDate(date) {
    const pad = n => n.toString().padStart(2, '0');
    return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}T${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
  }

  /**
   * Generate a UUID for new events
   */
  generateUID() {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
      const r = Math.random() * 16 | 0;
      const v = c === 'x' ? r : (r & 0x3 | 0x8);
      return v.toString(16);
    });
  }

  /**
   * Create a new event
   */
  async createEvent(calendarPath, event) {
    const uid = event.uid || this.generateUID();
    const ics = this.eventToICS({ ...event, uid });
    const eventPath = `${calendarPath}${uid}.ics`;

    await this.request('PUT', eventPath, ics);
    return { ...event, uid, href: eventPath };
  }

  /**
   * Update an existing event
   */
  async updateEvent(event) {
    const ics = this.eventToICS(event);
    const headers = event.etag ? { 'If-Match': event.etag } : {};
    await this.request('PUT', event.href, ics, headers);
    return event;
  }

  /**
   * Delete an event
   */
  async deleteEvent(event) {
    const headers = event.etag ? { 'If-Match': event.etag } : {};
    await this.request('DELETE', event.href, null, headers);
  }

  /**
   * Convert event object to ICS string
   */
  eventToICS(event) {
    const lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//CalDAV Calendar View//EN',
      'BEGIN:VEVENT',
      `UID:${event.uid}`,
      `DTSTAMP:${this.formatICSDate(new Date())}`,
      `DTSTART:${this.formatICSDate(event.start)}`,
      `DTEND:${this.formatICSDate(event.end)}`,
      `SUMMARY:${this.escapeICS(event.title || '')}`,
    ];

    if (event.description) {
      lines.push(`DESCRIPTION:${this.escapeICS(event.description)}`);
    }

    if (event.location) {
      lines.push(`LOCATION:${this.escapeICS(event.location)}`);
    }

    lines.push('END:VEVENT', 'END:VCALENDAR');
    return lines.join('\r\n');
  }
}

// Export for use in other modules
window.CalDAVClient = CalDAVClient;

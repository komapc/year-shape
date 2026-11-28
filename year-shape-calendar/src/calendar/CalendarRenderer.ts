/**
 * Calendar renderer class for managing the visual layout
 */

import type { Direction, Season, CalendarEvent } from '../types';
import { CALENDAR_CONFIG } from '../utils/constants';
import { calculatePositionOnPath, degreesToRadians } from '../utils/math';
import { getMonthNamesShort, getMonthStartWeek, parseEventDate } from '../utils/date';
import { createElement } from '../utils/dom';
import { WeekElement } from './WeekElement';
import { t } from '../i18n';

export class CalendarRenderer {
  private container: HTMLElement;
  private weeks: WeekElement[] = [];
  private monthLabels: HTMLElement[] = [];
  private seasonLabels: HTMLElement[] = [];
  private currentWeekIndicator: HTMLElement | null = null;
  private centerInfo: HTMLElement | null = null;
  private monthDividers: SVGSVGElement | null = null;
  private direction: Direction = -1;
  private seasons: Season[] = [...CALENDAR_CONFIG.defaultSeasons]; // Always: winter, spring, summer, autumn
  private cornerRadius: number = 0.5; // 0 = square, 1 = circle
  private rotationOffset: number = 0; // 0, 90, 180, or 270 degrees
  private eventsByWeek: Record<number, CalendarEvent[]> = {};
  private timeUpdateInterval: number | null = null;

  constructor(
    container: HTMLElement,
    initialCornerRadius: number = 1,
    initialDirection: Direction = -1,
    initialRotationOffset: number = 0
  ) {
    this.container = container;
    this.cornerRadius = initialCornerRadius;
    this.direction = initialDirection;
    this.rotationOffset = initialRotationOffset;
    
    this.initializeWeeks();
    this.initializeMonthDividers();
    this.initializeMonthLabels();
    this.initializeSeasonLabels();
    this.initializeCurrentWeekIndicator();
    this.initializeCenterInfo();
    this.startTimeUpdates();
  }

  /**
   * Initialize week elements
   */
  private initializeWeeks = (): void => {
    // Clear existing weeks (but not month labels)
    const existingWeeks = this.container.querySelectorAll('.week');
    existingWeeks.forEach(el => el.remove());
    this.weeks = [];

    // Create week elements
    for (let i = 0; i < CALENDAR_CONFIG.totalWeeks; i++) {
      const seasonIndex = Math.floor((i / CALENDAR_CONFIG.totalWeeks) * 4);
      const season = this.seasons[seasonIndex % 4];
      const week = new WeekElement(i, season);
      
      this.weeks.push(week);
      this.container.appendChild(week.getElement());
    }
  };

  /**
   * Initialize month labels
   */
  private initializeMonthLabels = (): void => {
    const months = getMonthNamesShort();
    
    months.forEach((monthName, monthIndex) => {
      const label = createElement('div', [
        'month-label',
        'absolute',
        'text-xs',
        'font-medium',
        'pointer-events-auto',
        'cursor-pointer',
        'transition-all',
        'duration-300',
        'hover:scale-110',
        'hover:font-bold',
      ]);
      label.textContent = monthName;
      label.style.color = 'rgba(255, 255, 255, 0.4)';
      label.setAttribute('data-month-index', String(monthIndex));
      label.title = monthName; // Tooltip
      
      // Add hover effect to highlight month's weeks
      label.addEventListener('mouseenter', () => {
        this.handleMonthHover(monthIndex, true);
        label.style.color = 'rgba(59, 130, 246, 1)'; // Primary color on hover
      });
      label.addEventListener('mouseleave', () => {
        this.handleMonthHover(monthIndex, false);
        label.style.color = 'rgba(255, 255, 255, 0.4)'; // Back to original
      });
      
      this.monthLabels.push(label);
      this.container.appendChild(label);
    });
  };
  
  /**
   * Initialize the SVG overlay that holds the month-boundary divider lines.
   * Sits above the week cells but below the labels.
   */
  private initializeMonthDividers = (): void => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.classList.add('month-dividers');
    svg.style.position = 'absolute';
    svg.style.left = '0';
    svg.style.top = '0';
    svg.style.width = '100%';
    svg.style.height = '100%';
    svg.style.pointerEvents = 'none';
    svg.style.overflow = 'visible';
    this.monthDividers = svg;
    this.container.appendChild(svg);
  };

  /**
   * Draw a short radial tick at the start of each month so the 12 months are
   * visually separated on the week-cell ring.
   */
  private layoutMonthDividers = (
    centerX: number,
    centerY: number,
    radius: number,
    startAngleRad: number
  ): void => {
    const svg = this.monthDividers;
    if (!svg) return;

    const rect = this.container.getBoundingClientRect();
    svg.setAttribute('viewBox', `0 0 ${rect.width} ${rect.height}`);
    svg.innerHTML = '';

    const innerR = radius * 0.86;
    const outerR = radius * 1.14;

    for (let monthIndex = 0; monthIndex < 12; monthIndex++) {
      const weekIndex = getMonthStartWeek(monthIndex);
      const progress = weekIndex / CALENDAR_CONFIG.totalWeeks;
      const angle = startAngleRad + this.direction * progress * Math.PI * 2;

      const a = calculatePositionOnPath(centerX, centerY, innerR, angle, this.cornerRadius);
      const b = calculatePositionOnPath(centerX, centerY, outerR, angle, this.cornerRadius);

      const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      line.setAttribute('x1', a.x.toFixed(1));
      line.setAttribute('y1', a.y.toFixed(1));
      line.setAttribute('x2', b.x.toFixed(1));
      line.setAttribute('y2', b.y.toFixed(1));
      line.setAttribute('stroke', 'rgba(255, 255, 255, 0.55)');
      line.setAttribute('stroke-width', '2.5');
      line.setAttribute('stroke-linecap', 'round');
      svg.appendChild(line);
    }
  };

  /**
   * Handle month label hover - highlight all weeks in that month
   */
  private handleMonthHover = (monthIndex: number, isHovering: boolean): void => {
    const currentYear = new Date().getFullYear();
    const monthStartWeek = getMonthStartWeek(monthIndex, currentYear);
    
    // Calculate how many weeks this month spans (approximately 4-5 weeks)
    const nextMonthIndex = (monthIndex + 1) % 12;
    const nextMonthStartWeek = getMonthStartWeek(nextMonthIndex, currentYear);
    
    // Handle year boundary
    let weeksInMonth: number[];
    if (nextMonthStartWeek > monthStartWeek) {
      weeksInMonth = Array.from(
        { length: nextMonthStartWeek - monthStartWeek }, 
        (_, i) => monthStartWeek + i
      );
    } else {
      // December wrapping to January
      weeksInMonth = Array.from(
        { length: 52 - monthStartWeek }, 
        (_, i) => monthStartWeek + i
      );
    }
    
    // Apply/remove highlight to weeks in this month
    weeksInMonth.forEach(weekIndex => {
      const weekElement = this.weeks[weekIndex];
      if (weekElement) {
        const element = weekElement.getElement();
        if (isHovering) {
          element.style.transform = 'scale(2)';
          element.style.zIndex = '20';
          element.style.filter = 'brightness(1.3)';
        } else {
          element.style.transform = '';
          element.style.zIndex = '';
          element.style.filter = '';
        }
      }
    });
  };

  /**
   * Initialize season labels (localized)
   */
  private initializeSeasonLabels = (): void => {
    const trans = t();
    const seasonNames = [trans.winter, trans.spring, trans.summer, trans.autumn];
    
    seasonNames.forEach((seasonName, index) => {
      const label = createElement('div', [
        'season-label-dynamic',
        'absolute',
        'text-sm',
        'font-medium',
        'pointer-events-none',
        'transition-all',
        'duration-300',
      ]);
      label.textContent = seasonName;
      label.style.color = 'rgba(255, 255, 255, 0.6)';
      label.setAttribute('data-season-index', String(index));
      
      this.seasonLabels.push(label);
      this.container.appendChild(label);
    });
  };

  /**
   * Initialize current week indicator
   */
  private initializeCurrentWeekIndicator = (): void => {
    const indicator = createElement('div', [
      'current-week-indicator',
      'absolute',
      'pointer-events-none',
      'transition-all',
      'duration-300',
    ]);
    
    // Compact "today" pin: a filled arrowhead with a short stem, pointing
    // outward toward the current week. Sits just inside the ring.
    const isMobile = window.innerWidth <= 768;
    const arrowHeight = isMobile ? 30 : 40;
    indicator.innerHTML = `
      <svg width="26" height="${arrowHeight}" viewBox="0 0 26 ${arrowHeight}" fill="none" xmlns="http://www.w3.org/2000/svg">
        <line x1="13" y1="14" x2="13" y2="${arrowHeight - 3}"
              stroke="#60a5fa" stroke-width="3" stroke-linecap="round" opacity="0.55"/>
        <path d="M13 2 L21 15 Q13 11 5 15 Z"
              fill="#60a5fa" stroke="#bfdbfe" stroke-width="1" stroke-linejoin="round"/>
      </svg>
    `;
    
    this.currentWeekIndicator = indicator;
    this.container.appendChild(indicator);
  };

  /**
   * Initialize center info display
   */
  private initializeCenterInfo = (): void => {
    const centerInfo = createElement('div', [
      'center-info',
      'absolute',
      'pointer-events-none',
      'transition-all',
      'duration-300',
      'text-center',
    ]);
    
    centerInfo.style.cssText = `
      left: 50%;
      top: 50%;
      transform: translate(-50%, -50%);
      color: rgba(255, 255, 255, 0.8);
      font-size: 13px;
      line-height: 1.6;
      text-shadow: 0 2px 4px rgba(0, 0, 0, 0.3);
    `;
    
    this.centerInfo = centerInfo;
    this.container.appendChild(centerInfo);
    this.updateCenterInfo();
  };

  /**
   * Start time updates
   */
  private startTimeUpdates = (): void => {
    // Update every second
    this.timeUpdateInterval = window.setInterval(() => {
      this.updateCenterInfo();
    }, 1000);
  };

  /**
   * Stop time updates
   */
  private stopTimeUpdates = (): void => {
    if (this.timeUpdateInterval !== null) {
      clearInterval(this.timeUpdateInterval);
      this.timeUpdateInterval = null;
    }
  };

  /**
   * Update center info display
   */
  private updateCenterInfo = (): void => {
    if (!this.centerInfo) return;
    
    const now = new Date();
    
    // Format date: "Nov 7"
    const dateStr = now.toLocaleDateString('en-US', { 
      month: 'short', 
      day: 'numeric' 
    });
    
    // Format time: "14:35:22"
    const timeStr = now.toLocaleTimeString('en-US', { 
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    });
    
    // Get week number
    const startOfYear = new Date(now.getFullYear(), 0, 1);
    const diff = now.getTime() - startOfYear.getTime();
    const oneWeek = 1000 * 60 * 60 * 24 * 7;
    const weekNumber = Math.floor(diff / oneWeek);
    
    // Count today's events
    const todayEvents = this.getTodayEventCount();
    
    // Build HTML
    this.centerInfo.innerHTML = `
      <div style="font-size: 24px; font-weight: 700; letter-spacing: -0.01em; line-height: 1.1; margin-bottom: 6px;">${dateStr}</div>
      <div style="font-size: 15px; font-weight: 600; color: #60a5fa; margin-bottom: 10px; font-variant-numeric: tabular-nums;">${timeStr}</div>
      <div style="font-size: 11px; font-weight: 500; letter-spacing: 0.05em; text-transform: uppercase; opacity: 0.7;">Week ${weekNumber + 1}</div>
      <div style="font-size: 12px; font-weight: 600; margin-top: 4px; color: ${todayEvents > 0 ? '#34d399' : 'rgba(255, 255, 255, 0.55)'};">
        ${todayEvents} event${todayEvents !== 1 ? 's' : ''} today
      </div>
    `;
  };

  /**
   * Get count of events for today
   */
  private getTodayEventCount = (): number => {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);
    
    let count = 0;
    
    Object.values(this.eventsByWeek).forEach(weekEvents => {
      weekEvents.forEach(event => {
        if (!event.start) return;
        const eventDate = parseEventDate(event.start);
        if (eventDate >= today && eventDate < tomorrow) {
          count++;
        }
      });
    });
    
    return count;
  };

  /**
   * Layout weeks around the shape
   */
  layoutWeeks = (): void => {
    const rect = this.container.getBoundingClientRect();
    const centerX = rect.width / 2;
    const centerY = rect.height / 2;
    
    // Adjust radius to keep weeks inside the shape border
    // Smaller radius so weeks fit comfortably within the visible shape
    const baseRadius = Math.min(centerX, centerY);
    const radiusScale = 0.65 + (this.cornerRadius * 0.10); // 0.65-0.75 (tighter fit)
    const radius = baseRadius * radiusScale;

    const startAngleRad = degreesToRadians(CALENDAR_CONFIG.startAngle + this.rotationOffset);

    // Season colors for week highlights
    const seasonColors = [
      'rgba(59, 130, 246, 0.15)',   // Winter - blue
      'rgba(34, 197, 94, 0.15)',     // Spring - green
      'rgba(251, 146, 60, 0.15)',    // Summer - orange
      'rgba(168, 85, 247, 0.15)',    // Autumn - purple
    ];
    
    // Layout weeks
    this.weeks.forEach((week, index) => {
      const progress = index / CALENDAR_CONFIG.totalWeeks;
      const angle = startAngleRad + this.direction * progress * Math.PI * 2;
      
      const position = calculatePositionOnPath(centerX, centerY, radius, angle, this.cornerRadius);
      
      week.setPosition(position.x, position.y);
      
      // Update season and apply color
      const seasonIndex = Math.floor(progress * 4);
      const season = this.seasons[seasonIndex % 4];
      week.setSeason(season);
      week.setSeasonColor(seasonColors[seasonIndex % 4]);
    });

    // Draw month-boundary dividers
    this.layoutMonthDividers(centerX, centerY, radius, startAngleRad);

    // Layout month labels
    this.layoutMonthLabels(centerX, centerY, radius, startAngleRad);
    
    // Layout season labels
    this.layoutSeasonLabels(centerX, centerY, radius, startAngleRad);
    
    // Layout current week indicator
    this.layoutCurrentWeekIndicator(centerX, centerY, radius, startAngleRad);
  };

  /**
   * Layout month labels around the shape
   */
  private layoutMonthLabels = (
    centerX: number,
    centerY: number,
    radius: number,
    startAngleRad: number
  ): void => {
    const colors = [
      '#60a5fa', '#93c5fd', '#3b82f6', // Winter: shades of blue
      '#4ade80', '#86efac', '#22c55e', // Spring: shades of green
      '#fb923c', '#fdba74', '#f97316', // Summer: shades of orange
      '#c084fc', '#e9d5ff', '#a855f7', // Autumn: shades of purple
    ];
    
    this.monthLabels.forEach((label, monthIndex) => {
      const weekIndex = getMonthStartWeek(monthIndex);
      const progress = weekIndex / CALENDAR_CONFIG.totalWeeks;
      const angle = startAngleRad + this.direction * progress * Math.PI * 2;
      
      // Position labels closer to the weeks
      const labelRadius = radius * 1.18; // Closer to weeks for better readability
      const position = calculatePositionOnPath(centerX, centerY, labelRadius, angle, this.cornerRadius);
      
      // Apply color from palette
      label.style.color = colors[monthIndex];

      // Always horizontal/upright for readability (12 labels fit comfortably)
      label.style.writingMode = 'horizontal-tb';
      label.style.left = `${position.x}px`;
      label.style.top = `${position.y}px`;
      label.style.transform = 'translate(-50%, -50%)';
    });
  };

  /**
   * Layout season labels around the shape
   */
  private layoutSeasonLabels = (
    centerX: number,
    centerY: number,
    radius: number,
    startAngleRad: number
  ): void => {
    // Position season labels at the CENTER of each side (not quadrant midpoints)
    // Positions: Top (0°), Right (90°), Bottom (180°), Left (270°)
    this.seasons.forEach((season, seasonIndex) => {
      const label = this.seasonLabels[seasonIndex];
      if (!label) return;
      
      // Update label text to match current season order (localized)
      const trans = t();
      const seasonNames: Record<Season, string> = {
        winter: trans.winter,
        spring: trans.spring,
        summer: trans.summer,
        autumn: trans.autumn,
      };
      label.textContent = seasonNames[season];
      
      // Position at exact sides: 0°, 90°, 180°, 270° (0, 0.25, 0.5, 0.75 of full circle)
      const progress = seasonIndex * 0.25;
      const angle = startAngleRad + this.direction * progress * Math.PI * 2;
      
      // Position labels further out than months
      const labelRadius = radius * 1.45;
      const position = calculatePositionOnPath(centerX, centerY, labelRadius, angle, this.cornerRadius);
      
      // Always horizontal/upright for readability (4 season labels)
      label.style.writingMode = 'horizontal-tb';
      label.style.left = `${position.x}px`;
      label.style.top = `${position.y}px`;
      label.style.transform = 'translate(-50%, -50%)';
    });
  };

  /**
   * Layout current week indicator
   */
  private layoutCurrentWeekIndicator = (
    centerX: number,
    centerY: number,
    radius: number,
    startAngleRad: number
  ): void => {
    if (!this.currentWeekIndicator) return;
    
    // Calculate current week number (0-51)
    const now = new Date();
    const startOfYear = new Date(now.getFullYear(), 0, 1);
    const diff = now.getTime() - startOfYear.getTime();
    const oneWeek = 1000 * 60 * 60 * 24 * 7;
    const currentWeek = Math.floor(diff / oneWeek);

    // Add glow effect to current week
    this.weeks.forEach((week, index) => {
      if (index === currentWeek) {
        week.getElement().classList.add('current-week');
      } else {
        week.getElement().classList.remove('current-week');
      }
    });
    
    // Position indicator at current week
    const progress = currentWeek / CALENDAR_CONFIG.totalWeeks;
    const angle = startAngleRad + this.direction * progress * Math.PI * 2;
    
    // Position arrow pointing OUTWARD toward the week
    // Arrow starts closer to center and extends far out to almost touch the week
    const indicatorRadius = radius * 0.88; // Sit just inside the ring, near the current week
    const position = calculatePositionOnPath(centerX, centerY, indicatorRadius, angle, this.cornerRadius);
    
    // Calculate rotation to point OUTWARD toward the week
    // SVG arrow points UPWARD by default
    // Math angle: 0° = right (3 o'clock), increases counter-clockwise
    // To align: since arrow is UP (90° in math), we need angle + 90°
    const angleDegrees = (angle * 180 / Math.PI);
    const rotationAngle = angleDegrees + 90;
    
    this.currentWeekIndicator.style.left = `${position.x}px`;
    this.currentWeekIndicator.style.top = `${position.y}px`;
    this.currentWeekIndicator.style.transform = `translate(-50%, -50%) rotate(${rotationAngle}deg)`;
    this.currentWeekIndicator.style.opacity = '0.8';
  };

  /**
   * Set corner radius (0 = square, 1 = circle)
   */
  setCornerRadius = (radius: number): void => {
    // Map slider value directly: 0-50 → 0-1
    this.cornerRadius = Math.max(0, Math.min(1, radius / 50));
    this.layoutWeeks();
  };

  /**
   * Set direction (clockwise or counter-clockwise)
   */
  setDirection = (direction: Direction): void => {
    this.direction = direction;
    this.layoutWeeks();
  };

  /**
   * Get current direction
   */
  getDirection = (): Direction => {
    return this.direction;
  };

  /**
   * Toggle direction
   */
  toggleDirection = (): Direction => {
    this.direction = this.direction === 1 ? -1 : 1;
    this.layoutWeeks();
    return this.direction;
  };

  /**
   * Shift entire calendar clockwise by 90 degrees
   * Rotates months, weeks, seasons, and indicators together
   * @returns {number} The new rotation offset
   */
  shiftSeasons = (): number => {
    // Increment rotation by 90 degrees (clockwise)
    this.rotationOffset = (this.rotationOffset + 90) % 360;
    
    // Re-layout everything with new rotation
    this.layoutWeeks();
    
    return this.rotationOffset;
  };

  /**
   * Get current seasons order
   */
  getSeasons = (): Season[] => {
    return [...this.seasons];
  };

  /**
   * Update events for weeks
   */
  updateEvents = (eventsByWeek: Record<number, CalendarEvent[]>): void => {
    // Store events data for today's event count
    this.eventsByWeek = eventsByWeek;
    
    this.weeks.forEach((week) => {
      const weekIndex = week.getWeekIndex();
      const events = eventsByWeek[weekIndex] || [];
      week.setEvents(events);
    });
    
    // Update center info to reflect new event count
    this.updateCenterInfo();
  };

  /**
   * Set click handler for all weeks
   */
  onWeekClick = (callback: (weekIndex: number, event?: MouseEvent) => void): void => {
    this.weeks.forEach((week) => {
      week.onClick(callback);
    });
  };

  /**
   * Get a specific week
   */
  getWeek = (weekIndex: number): WeekElement | undefined => {
    return this.weeks[weekIndex];
  };

  /**
   * Get all weeks
   */
  getAllWeeks = (): WeekElement[] => {
    return this.weeks;
  };

  /**
   * Cleanup method to stop timers
   */
  destroy = (): void => {
    this.stopTimeUpdates();
  };
}


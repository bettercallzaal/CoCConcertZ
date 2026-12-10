"use client";

import { useEffect, useState } from "react";
import { getEvents } from "@/lib/db";
import type { Event } from "@/lib/types";

const HARDCODED_EVENTS = [
  {
    id: "hc-8",
    tag: "Next Up",
    name: "+COC CONCERTZ #8",
    desc: "Sat 9 Jan 2027, 6 PM EST. Sign up at ticket.cocconcertz.com to be notified.",
    date: "SAT 9 JAN 2027 @ 6PM EST",
    isNextUp: true,
    rsvpLink: "https://ticket.cocconcertz.com",
  },
];

function formatEventDate(date: Date): string {
  const hasExplicitTime = date.getUTCHours() !== 0 || date.getUTCMinutes() !== 0;
  const datePart = date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: hasExplicitTime ? "America/New_York" : "UTC",
  }).toUpperCase();
  if (!hasExplicitTime) {
    return `${datePart} @ 6PM EST`;
  }
  const timePart = date
    .toLocaleTimeString("en-US", {
      hour: "numeric",
      minute: date.getUTCMinutes() ? "2-digit" : undefined,
      hour12: true,
      timeZone: "America/New_York",
      timeZoneName: "short",
    })
    .toUpperCase()
    .replace(/\s+(AM|PM)/, "$1");
  return `${datePart} @ ${timePart}`;
}

export default function UpcomingShows() {
  const [events, setEvents] = useState<Event[]>([]);
  const [useFirestore, setUseFirestore] = useState(false);

  useEffect(() => {
    getEvents()
      .then((all) => {
        const upcoming = all.filter(
          (e) => e.status === "upcoming" || e.status === "live"
        );
        if (upcoming.length > 0) {
          setEvents(upcoming);
          setUseFirestore(true);
        }
      })
      .catch((err) => {
        console.warn("UpcomingShows: Firestore fetch failed, using hardcoded data", err);
      });
  }, []);

  return (
    <section className="reveal" style={{ marginTop: 100 }}>
      <span className="section-label">Schedule</span>
      <h2>UPCOMING SHOWS</h2>
      <ul className="schedule-list">
        {useFirestore
          ? events.map((event, i) => {
              const inner = (
                <>
                  <div className="event-info">
                    <span className="event-tag">
                      {event.status === "live" ? "LIVE NOW" : i === 0 ? "Next Up" : "Announced"}
                    </span>
                    <span className="event-name">+COC CONCERTZ #{event.number}</span>
                    <span className="event-desc">{event.description}</span>
                  </div>
                  <span className="event-date">{formatEventDate(event.date)}</span>
                </>
              );
              return event.rsvpLink ? (
                <li key={event.id} className={`reveal reveal-delay-${i + 1}${i === 0 ? " next-up" : ""}`}>
                  <a href={event.rsvpLink} target="_blank" rel="noopener" className="event-link">{inner}</a>
                </li>
              ) : (
                <li key={event.id} className={`reveal reveal-delay-${i + 1}${i === 0 ? " next-up" : ""}`}>{inner}</li>
              );
            })
          : HARDCODED_EVENTS.map((event) => {
              const inner = (
                <>
                  <div className="event-info">
                    <span className="event-tag">{event.tag}</span>
                    <span className="event-name">{event.name}</span>
                    <span className="event-desc">{event.desc}</span>
                  </div>
                  <span className="event-date">{event.date}</span>
                </>
              );
              return event.rsvpLink ? (
                <li key={event.id} className={`reveal reveal-delay-${event.isNextUp ? "1" : "2"}${event.isNextUp ? " next-up" : ""}`}>
                  <a href={event.rsvpLink} target="_blank" rel="noopener" className="event-link">{inner}</a>
                </li>
              ) : (
                <li key={event.id} className={`reveal reveal-delay-${event.isNextUp ? "1" : "2"}${event.isNextUp ? " next-up" : ""}`}>{inner}</li>
              );
            })}
      </ul>
    </section>
  );
}

// The 13 resources the public site shipped with, offered as a one-click starting set in the portal.
// Three links are placeholders ("#") and need real URLs before they are useful.
import type { SiteResourceInput } from '@/types/siteResource'

export const STARTER_SITE_RESOURCES: SiteResourceInput[] = [
  {
    title: "Online Prayer Zoom",
    description: "Join our regular online prayer gatherings via Zoom.",
    category: "links",
    type: "link",
    url: "#",
    icon: "arrow-right",
    order: 1
  },
  {
    title: "Shared Calendar",
    description: "Subscribe to our community calendar in your preferred app.",
    category: "links",
    type: "link",
    url: "calendar.html",
    icon: "calendar",
    order: 2
  },
  {
    title: "Shared Documents",
    description: "Access community documents, study guides, and resources.",
    category: "links",
    type: "link",
    url: "#",
    icon: "document",
    order: 3
  },
  {
    title: "Daily Lectionary",
    description: "Follow along with daily scripture readings from the lectionary.",
    category: "links",
    type: "external",
    url: "https://lectionary.library.vanderbilt.edu/",
    icon: "book",
    order: 4
  },
  {
    title: "The Ruthless Elimination of Hurry",
    description: "John Mark Comer - On slowing down and practicing presence in a busy world.",
    category: "reading",
    type: "book",
    url: "",
    author: "John Mark Comer",
    order: 5
  },
  {
    title: "Life Together",
    description: "Dietrich Bonhoeffer - A classic on Christian community and shared life.",
    category: "reading",
    type: "book",
    url: "",
    author: "Dietrich Bonhoeffer",
    order: 6
  },
  {
    title: "The Celtic Way of Evangelism",
    description: "George Hunter III - Insights from Celtic Christianity for today.",
    category: "reading",
    type: "book",
    url: "",
    author: "George Hunter III",
    order: 7
  },
  {
    title: "Simply Christian",
    description: "N.T. Wright - An accessible introduction to Christianity.",
    category: "reading",
    type: "book",
    url: "",
    author: "N.T. Wright",
    order: 8
  },
  {
    title: "Daily Prayer Office",
    description: "A simple morning and evening prayer structure you can use at home.",
    category: "prayer",
    type: "download",
    url: "#",
    icon: "clock",
    order: 9
  },
  {
    title: "Lectio 365",
    description: "We recommend Lectio 365 and Pray As You Go for daily prayer.",
    category: "prayer",
    type: "external",
    url: "https://www.24-7prayer.com/resource/lectio-365/",
    icon: "bell",
    order: 10
  },
  {
    title: "Examen Guide",
    description: "Learn the ancient practice of Ignatian Examen for daily reflection.",
    category: "prayer",
    type: "download",
    url: "#",
    icon: "document",
    order: 11
  },
  {
    title: "The Bible Project",
    description: "Excellent animated videos exploring the books and themes of the Bible.",
    category: "media",
    type: "video",
    url: "https://bibleproject.com/",
    icon: "video",
    order: 12
  },
  {
    title: "Podcasts We Love",
    description: "A curated list of podcasts for spiritual growth and theological exploration.",
    category: "media",
    type: "link",
    url: "#",
    icon: "headphones",
    order: 13
  }
]

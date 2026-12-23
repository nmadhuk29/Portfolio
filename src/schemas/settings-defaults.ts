/* Apart from settings.ts because the menu and footer read these in the browser: imported from
   there, they brought the whole of zod into every public page. */

const defaultBrand = {
  name: "madhu",
  suffix: ".edit",
  homeLabel: "madhu.edit home",
};

const defaultNavigation = {
  captionPrefix: "—",
  drawingRoomCaption: "The Drawing Room",
  workLabel: "Work",
  drawingRoomLabel: "Drawing Room",
  resumeLabel: "Resume",
  contactLabel: "Get in touch",
  portfolioLabel: "Portfolio",
  skipLinkLabel: "Skip to the work",
};

const defaultFooter = {
  eyebrow: "End credits · Bengaluru",
  craftEyebrow: "The craft",
  craftHeading: "Built in the cut.",
  craftDescription: "From the first assembly to the final colour pass.",
  skills: [
    { id: "story-edit", number: "01", label: "Story edit" },
    { id: "premiere", number: "02", label: "Premiere Pro" },
    { id: "after-effects", number: "03", label: "After Effects" },
    { id: "colour", number: "04", label: "Colour & finish" },
    { id: "direction", number: "05", label: "On-camera direction" },
  ],
  exploreHeading: "Explore",
  selectedWorkLabel: "Selected work",
  experienceLabel: "Experience",
  copyrightPrefix: "©",
  closingLine: "Stories shaped in Bengaluru",
};

export const defaultSiteSettings = {
  ownerName: "N Madhu Kumar",
  brand: defaultBrand,
  navigation: defaultNavigation,
  footer: defaultFooter,
};

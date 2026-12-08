import packageJson from "../../package.json";

const currentYear = new Date().getFullYear();

export const APP_CONFIG = {
  name: "ILMU Audit System",
  url: "https://github.com/moonjiqgoodman/ctrl-alt-del-IS",
  repository: "https://github.com/moonjiqgoodman/ctrl-alt-del-IS",
  version: packageJson.version,
  copyright: `© ${currentYear}, ILMU Audit System.`,
  meta: {
    title: "ILMU Audit System: Tool Inventory & Dispatch Tracking",
    description:
      "Tool inventory, outstation dispatch, site readiness audit and document management system built with Next.js and Supabase.",
  },
};

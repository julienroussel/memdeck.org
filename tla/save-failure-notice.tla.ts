/**
 * How often one lost session is reported. The history no longer fits in
 * localStorage; the small breadcrumb still does. Each toast for a session
 * clears its breadcrumb (`clearLastSaveFailedBreadcrumbForSession`).
 */
let page: "visible" | "hidden" | "next-page" = "visible";
let breadcrumb = false;
let notices = 0;

/** `handlePageHidden`: the checkpoint fails and writes the breadcrumb. */
export const hideTab = () => {
  if (page === "visible") {
    page = "hidden";
    breadcrumb = true;
  }
};

export const showTab = () => {
  if (page === "hidden") {
    page = "visible";
  }
};

/** The unmount cleanup fails and notifies, then the next `useSession` mounts. */
export const openAnotherTrainingPage = () => {
  if (page !== "visible") {
    return;
  }
  page = "next-page";
  // The cleanup's toast, which clears this session's breadcrumb.
  notices += 1;
  breadcrumb = false;
  // The next mount reports a breadcrumb still there.
  if (breadcrumb) {
    notices += 1;
  }
};

export const oneLostSessionIsReportedOnce = (): boolean => notices <= 1;

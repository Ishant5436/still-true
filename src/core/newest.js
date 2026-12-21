/**
 * For requests that can finish out of order. Only the newest one reports, so a slow reply to an older
 * choice never replaces the reply to the current one.
 */
export const newestOnly = () => {
  let newest = 0;
  return async (work, report) => {
    newest += 1;
    const turn = newest;
    let outcome;
    try {
      outcome = { data: await work() };
    } catch (error) {
      outcome = { error: error.message };
    }
    if (turn === newest) report(outcome);
  };
};

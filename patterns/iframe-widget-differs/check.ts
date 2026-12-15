// The case for pattern iframe-widget-differs: the code a user would write for their own page.
// The tool lives in the booking widget's iframe; the check finds tools in every frame, so the case
// names it like any other. The UI path and the state reader reach into the frame the way a person's
// eyes and clicks do. In your own test:
//   await page.goto('/classes/evening-pottery');
//   await expect(page).toHaveToolParity(bookCase);
import { defineToolCase } from 'webmcp-parity';

export default defineToolCase({
  // The tool path: ask the widget's tool for 4 tickets, over the limit of 2.
  tool: { name: 'book_tickets', input: { count: 4 } },

  // The UI path: a person types 4 into the widget and presses Book.
  ui: async (page) => {
    const widget = page.frameLocator('#booking');
    await widget.getByRole('spinbutton', { name: 'How many' }).fill('4');
    await widget.getByRole('button', { name: 'Book' }).click();
  },

  // What to compare, read inside the widget: the tickets booked and the message. The message keeps
  // the fixed page's green honest: both paths must show the same refusal.
  state: async (page) => {
    const widget = page.frameLocator('#booking');
    return {
      tickets: await widget.getByTestId('tickets').textContent(),
      message: await widget.getByTestId('message').textContent(),
    };
  },
});

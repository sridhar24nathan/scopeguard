import { rupees } from './api.js';

// Shows the server's figures; nothing is calculated here.
export function Breakdown({ order }) {
  if (order.totalPaise == null) return null;
  return (
    <div className="muted">
      <p>{order.hours} h × {rupees(order.rate)} = {rupees(order.subtotalPaise / 100)}{order.gstPaise > 0 && <><br />GST 18%: {rupees(order.gstPaise / 100)}</>}<br /><strong>Total {rupees(order.totalPaise / 100)}</strong></p>
      {order.gstPaise > 0 && <p className="tiny">GST shown for convenience; check with your accountant.</p>}
    </div>
  );
}

// A label, its input and its error message. The input points to the message with aria-describedby.
import styles from './Form.module.css';

export default function Field({ name, label, error, hint, children }) {
  return (
    <div className={styles.field}>
      <label htmlFor={name}>{label}</label>
      {hint && <span className="muted small">{hint}</span>}
      {children}
      {/* Always there, so the page doesn't move when a message appears. Otherwise the button
          could slip away between pressing and releasing the mouse, and the click would be lost. */}
      <span id={`${name}-error`} className={styles.error}>{error}</span>
    </div>
  );
}

/** The Zenith Mentor name in its two brand colours. Size and spacing come from the caller. */
export default function BrandWordmark({ className = '' }) {
  return (
    <span className={`font-extrabold ${className}`}>
      <span className="text-brand-green-600">Zenith</span>{' '}
      <span className="text-brand-navy-600">Mentor</span>
    </span>
  );
}

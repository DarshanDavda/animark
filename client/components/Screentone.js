export default function Screentone({ className = "", children, ...props }) {
  return (
    <div className={`screentone ${className}`} {...props}>
      {children}
    </div>
  );
}

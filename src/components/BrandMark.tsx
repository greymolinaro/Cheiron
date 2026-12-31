export function BrandMark({ className = 'w-7 h-7' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect width="36" height="36" rx="8" fill="#0F172A" />
      <path
        d="M18 6.5L27 11.5V20.5C27 25.1 23.2 28.4 18 30C12.8 28.4 9 25.1 9 20.5V11.5L18 6.5Z"
        stroke="#C69A61"
        strokeWidth="1.6"
      />
      <path
        d="M21.5 14.5C20.5 13.5 19.3 13 18 13C15.2 13 13 15.2 13 18C13 20.8 15.2 23 18 23C19.3 23 20.5 22.5 21.5 21.5"
        stroke="#F8FAFC"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <circle cx="21.5" cy="18" r="1.6" fill="#C69A61" />
    </svg>
  );
}

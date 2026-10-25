export function SeeMore({
  expanded,
  onClick,
}: {
  expanded?: boolean;
  onClick?: () => void;
}) {
  return (
    <button type="button" className={expanded ? 'see-more open' : 'see-more'} onClick={onClick}>
      <span className="see-more-label">{expanded ? 'See less' : 'See more'}</span>
      <svg
        className="see-more-chevron"
        viewBox="0 0 14 8"
        width="14"
        height="8"
        aria-hidden="true"
      >
        <path
          d="M1.25 1.4L7 6.6L12.75 1.4"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </button>
  );
}

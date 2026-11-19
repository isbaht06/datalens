import { classNames } from "../../utils/classNames";

// White rounded card with the HUD border and soft shadow.
// `padded={false}` is for cards that contain a full-width table.
export default function Card({
  as: Tag = "section",
  padded = true,
  className,
  children,
  ...rest
}) {
  return (
    <Tag
      className={classNames(
        "rounded-card border border-line bg-surface shadow-card",
        padded && "p-4 sm:p-6",
        className,
      )}
      {...rest}
    >
      {children}
    </Tag>
  );
}

import { useRef, useState } from "react";
import { CloudUpload } from "lucide-react";

// Drag-and-drop area plus a keyboard-friendly "browse" action. It only reports the chosen files;
// validation and uploading happen elsewhere.
export default function DropZone({ onFiles, maxUploadMb, allowedExtensions }) {
  const inputRef = useRef(null);
  const [isDragging, setIsDragging] = useState(false);

  const openPicker = () => inputRef.current?.click();

  function handleKeyDown(event) {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      openPicker();
    }
  }

  function handleDragOver(event) {
    event.preventDefault(); // required, otherwise the browser refuses the drop
    setIsDragging(true);
  }

  function handleDrop(event) {
    event.preventDefault(); //allows dropping files onto the area
    setIsDragging(false);
    if (event.dataTransfer.files.length > 0)
      onFiles(Array.from(event.dataTransfer.files));
  }

  function handleInputChange(event) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = ""; // lets the same file be chosen again later
    if (files.length > 0) onFiles(files); 
  }

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label="Choose a CSV or Excel file to upload"
      onClick={openPicker}
      onKeyDown={handleKeyDown}
      onDragOver={handleDragOver}
      onDragLeave={() => setIsDragging(false)}
      onDrop={handleDrop}
      className={`flex cursor-pointer flex-col items-center gap-3 rounded-2xl border-2 border-dashed px-6 py-14 text-center transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
        isDragging
          ? "border-primary bg-primary-soft"
          : "border-line bg-surface hover:border-primary"
      }`}
    >
      <span className="flex h-14 w-14 items-center justify-center rounded-full bg-primary-soft text-primary">
        <CloudUpload size={28} aria-hidden="true" />
      </span>
      <p className="text-base font-semibold text-ink">
        Drag and drop your file here
      </p>
      <p className="text-sm text-muted">
        or <span className="font-medium text-primary">browse files</span>
      </p>
      <p className="text-xs text-muted">
        Supported: {allowedExtensions.join(", ")}
        {maxUploadMb ? ` · Up to ${maxUploadMb} MB` : ""}
      </p>
      <input
        ref={inputRef}
        type="file"
        accept={allowedExtensions.join(",")}
        className="hidden"
        onClick={(event) => event.stopPropagation()}
        onChange={handleInputChange}
      />
    </div>
  );
}

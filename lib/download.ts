/** Saves `text` as a file through a temporary link. Extension pages can do this without the downloads permission. */
const downloadText = (fileName: string, text: string, type: string) => {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Give the browser a moment to start the download before the blob is released.
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 10_000);
};

export { downloadText };

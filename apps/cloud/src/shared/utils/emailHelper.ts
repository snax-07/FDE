function formatDateTime(timestamp: string | Date): {
    date : string,
    time : string
} {
    const date = new Date(timestamp);

  if (Number.isNaN(date.getTime())) {
    throw new Error("Invalid date timestamp");
  }

  const options = {
    timeZone: "Asia/Kolkata",
  };

  return {
    date: new Intl.DateTimeFormat("en-IN", {
      ...options,
      day: "2-digit",
      month: "long",
      year: "numeric",
    }).format(date),

    time: new Intl.DateTimeFormat("en-IN", {
      ...options,
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: true,
    }).format(date) + " IST",
  };
}


export default formatDateTime
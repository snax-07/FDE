import { _redis_client_error } from "../../domain/errors";
import _redis_client from "./redis-client";

_redis_client.on("error" , (e : any) => {
    _redis_client_error({
        message : "Cache got error !",
        error_code : e.errorCode
    });
});
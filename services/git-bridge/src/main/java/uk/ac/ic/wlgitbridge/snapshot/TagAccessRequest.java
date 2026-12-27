package uk.ac.ic.wlgitbridge.snapshot;

import com.google.api.client.auth.oauth2.Credential;
import com.google.gson.JsonElement;
import uk.ac.ic.wlgitbridge.snapshot.base.HTTPMethod;
import uk.ac.ic.wlgitbridge.snapshot.base.Result;
import uk.ac.ic.wlgitbridge.snapshot.base.SnapshotAPIRequest;
import uk.ac.ic.wlgitbridge.snapshot.exception.FailedConnectionException;

/** Tag pushes do not submit a snapshot, so authorize them independently. */
public final class TagAccessRequest extends SnapshotAPIRequest<Result> {
  public TagAccessRequest(Credential credential, String project) {
    super(project, "/tag-access", credential);
  }

  @Override
  protected HTTPMethod httpMethod() {
    return HTTPMethod.GET;
  }

  @Override
  protected Result parseResponse(JsonElement json) throws FailedConnectionException {
    if (!json.getAsJsonObject().get("allowed").getAsBoolean()) {
      throw new FailedConnectionException();
    }
    return null;
  }
}

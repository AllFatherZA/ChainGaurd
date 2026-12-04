// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC165} from "./interfaces/IERC165.sol";
import {IReceiver} from "./interfaces/IReceiver.sol";
import {IChainGaurdReports} from "./interfaces/IChainGaurdReports.sol";

/// @title ChainGaurdReceiver
/// @notice Accepts verified Chainlink CRE reports and applies report-status
///         updates to ChainGaurdReports.
/// @dev The contract authenticates (1) the configured Keystone Forwarder,
///      (2) the workflow ID, and (3) the workflow owner contained in metadata.
///      It also requires a unique application-level updateId in each payload
///      to prevent replaying the same status update.
contract ChainGaurdReceiver is IReceiver {
    error Unauthorized();
    error InvalidAddress();
    error InvalidWorkflowIdentity();
    error InvalidMetadataLength(uint256 actualLength);
    error InvalidPayloadLength(uint256 actualLength);
    error InvalidUpdateId();
    error UpdateAlreadyProcessed(bytes32 updateId);
    error InvalidStatus();

    event OwnershipTransferred(address indexed previousOwner, address indexed newOwner);
    event ForwarderUpdated(address indexed previousForwarder, address indexed newForwarder);
    event WorkflowIdentityUpdated(
        bytes32 indexed previousWorkflowId,
        bytes32 indexed newWorkflowId,
        address previousWorkflowOwner,
        address newWorkflowOwner
    );
    event WorkflowReportProcessed(
        bytes32 indexed updateId,
        uint256 indexed reportId,
        IChainGaurdReports.Status status
    );

    address public owner;
    address public forwarder;
    IChainGaurdReports public immutable reports;

    bytes32 public expectedWorkflowId;
    address public expectedWorkflowOwner;

    mapping(bytes32 updateId => bool processed) public processedUpdates;

    modifier onlyOwner() {
        if (msg.sender != owner) revert Unauthorized();
        _;
    }

    constructor(
        address forwarderAddress,
        address reportsAddress,
        bytes32 workflowId,
        address workflowOwner
    ) {
        if (
            forwarderAddress == address(0) ||
            reportsAddress == address(0) ||
            workflowId == bytes32(0) ||
            workflowOwner == address(0)
        ) {
            revert InvalidAddress();
        }

        owner = msg.sender;
        forwarder = forwarderAddress;
        reports = IChainGaurdReports(reportsAddress);
        expectedWorkflowId = workflowId;
        expectedWorkflowOwner = workflowOwner;

        emit OwnershipTransferred(address(0), msg.sender);
        emit ForwarderUpdated(address(0), forwarderAddress);
        emit WorkflowIdentityUpdated(bytes32(0), workflowId, address(0), workflowOwner);
    }

    /// @inheritdoc IReceiver
    function onReport(
        bytes calldata metadata,
        bytes calldata report
    ) external override {
        if (msg.sender != forwarder) revert Unauthorized();

        (bytes32 workflowId, , address workflowOwner) = _decodeMetadata(metadata);

        if (
            workflowId != expectedWorkflowId ||
            workflowOwner != expectedWorkflowOwner
        ) {
            revert InvalidWorkflowIdentity();
        }

        // The CRE workflow must encode:
        // (bytes32 updateId, uint256 reportId, uint8 status)
        // as an ABI tuple. The ABI representation occupies exactly 96 bytes.
        if (report.length != 96) revert InvalidPayloadLength(report.length);

        (
            bytes32 updateId,
            uint256 reportId,
            IChainGaurdReports.Status status
        ) = abi.decode(report, (bytes32, uint256, IChainGaurdReports.Status));

        if (updateId == bytes32(0)) revert InvalidUpdateId();
        if (processedUpdates[updateId]) revert UpdateAlreadyProcessed(updateId);
        if (
            status != IChainGaurdReports.Status.Reviewed &&
            status != IChainGaurdReports.Status.Rejected
        ) {
            revert InvalidStatus();
        }

        // Effects before interaction. If updateStatus reverts, this write is
        // reverted atomically with the transaction.
        processedUpdates[updateId] = true;
        reports.updateStatus(reportId, status);

        emit WorkflowReportProcessed(updateId, reportId, status);
    }

    /// @notice Update the trusted Forwarder. Use the official address for the
    ///         destination network; use a mock only in local simulation.
    function setForwarder(address newForwarder) external onlyOwner {
        if (newForwarder == address(0)) revert InvalidAddress();

        address previousForwarder = forwarder;
        forwarder = newForwarder;
        emit ForwarderUpdated(previousForwarder, newForwarder);
    }

    /// @notice Update the exact CRE workflow identity accepted by this receiver.
    function setExpectedWorkflow(
        bytes32 newWorkflowId,
        address newWorkflowOwner
    ) external onlyOwner {
        if (newWorkflowId == bytes32(0) || newWorkflowOwner == address(0)) {
            revert InvalidWorkflowIdentity();
        }

        bytes32 previousWorkflowId = expectedWorkflowId;
        address previousWorkflowOwner = expectedWorkflowOwner;

        expectedWorkflowId = newWorkflowId;
        expectedWorkflowOwner = newWorkflowOwner;

        emit WorkflowIdentityUpdated(
            previousWorkflowId,
            newWorkflowId,
            previousWorkflowOwner,
            newWorkflowOwner
        );
    }

    function transferOwnership(address newOwner) external onlyOwner {
        if (newOwner == address(0)) revert InvalidAddress();

        address previousOwner = owner;
        owner = newOwner;
        emit OwnershipTransferred(previousOwner, newOwner);
    }

    /// @notice ERC-165 interface detection required by KeystoneForwarder.
    function supportsInterface(bytes4 interfaceId) external pure override returns (bool) {
        return
            interfaceId == type(IReceiver).interfaceId ||
            interfaceId == type(IERC165).interfaceId;
    }

    /// @dev Keystone metadata is packed as:
    ///      bytes32 workflowId | bytes10 workflowName | address workflowOwner
    ///      (62 bytes). Production Forwarder delivery commonly supplies a
    ///      64-byte metadata slice; the final two bytes are not part of the
    ///      workflow identity and are intentionally ignored.
    function _decodeMetadata(
        bytes calldata metadata
    ) internal pure returns (
        bytes32 workflowId,
        bytes10 workflowName,
        address workflowOwner
    ) {
        if (metadata.length < 62) {
            revert InvalidMetadataLength(metadata.length);
        }

        assembly {
            workflowId := calldataload(metadata.offset)
            workflowName := calldataload(add(metadata.offset, 32))
            workflowOwner := shr(96, calldataload(add(metadata.offset, 42)))
        }
    }
}
